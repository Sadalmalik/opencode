export * as SessionInstructionImports from "./instruction-imports.js"

import { Effect } from "effect"

/** Maximum nesting depth for `@path` instruction imports, matching Claude Code's limit. */
export const MAX_DEPTH = 5

/** Upper bound on bytes added by imports to one instruction file. */
export const MAX_TOTAL_BYTES = 2 * 1024 * 1024

export type ReadResult =
  | { readonly type: "file"; readonly content: string }
  | { readonly type: "unavailable" }
  | { readonly type: "missing" }

export interface Host {
  /** Resolves `target` relative to the file at `fromPath`; undefined when the target cannot be resolved. */
  readonly resolve: (target: string, fromPath: string) => Effect.Effect<string | undefined>
  readonly read: (filepath: string) => Effect.Effect<ReadResult>
}

export type ExpandResult =
  | { readonly type: "expanded"; readonly content: string; readonly imports: ReadonlyArray<string> }
  | { readonly type: "unavailable" }

interface ImportLine {
  readonly line: number
  readonly target: string
}

const FENCE = /^\s*(```|~~~)/

const stripQuotes = (value: string) => {
  const first = value[0]
  if (value.length >= 2 && (first === '"' || first === "'") && value[value.length - 1] === first) {
    return value.slice(1, -1).trim()
  }
  return value
}

/** Finds lines that are an `@path` import outside fenced code blocks. */
export function parseImports(content: string): ReadonlyArray<ImportLine> {
  const lines = content.split(/\r?\n/)
  const found: ImportLine[] = []
  let fenced = false
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    if (FENCE.test(line)) {
      fenced = !fenced
      continue
    }
    if (fenced) continue
    const trimmed = line.trim()
    if (!trimmed.startsWith("@") || trimmed.length <= 1) continue
    const target = stripQuotes(trimmed.slice(1).trim())
    if (target.length === 0) continue
    found.push({ line: index, target })
  }
  return found
}

interface ExpandInput {
  readonly path: string
  readonly content: string
  readonly host: Host
  readonly depth?: number
  readonly stack?: ReadonlySet<string>
  readonly imports?: ReadonlySet<string>
  readonly budget?: { remaining: number }
}

/**
 * Replaces `@path` lines with the contents of the referenced file. Missing, cyclic, over-depth or oversized
 * imports are left as written; a transient environment failure marks the whole file unavailable so stored
 * instructions keep standing.
 */
export const expand = (input: ExpandInput): Effect.Effect<ExpandResult> =>
  Effect.gen(function* () {
    const depth = input.depth ?? 0
    const stack = input.stack ?? new Set([input.path])
    const imports = new Set(input.imports ?? [])
    const budget = input.budget ?? { remaining: MAX_TOTAL_BYTES }
    const parsed = new Map(parseImports(input.content).map((item) => [item.line, item.target] as const))
    const lines = input.content.split(/\r?\n/)
    const output: string[] = []

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]
      const target = parsed.get(index)
      if (target === undefined || depth >= MAX_DEPTH) {
        output.push(line)
        continue
      }
      const resolved = yield* input.host.resolve(target, input.path)
      if (!resolved || stack.has(resolved)) {
        output.push(line)
        continue
      }
      const read = yield* input.host.read(resolved)
      if (read.type === "unavailable") return { type: "unavailable" }
      if (read.type === "missing" || read.content.length > budget.remaining) {
        output.push(line)
        continue
      }
      const nextStack = new Set(stack)
      nextStack.add(resolved)
      const nextImports = new Set(imports)
      nextImports.add(resolved)
      const nested = yield* expand({
        path: resolved,
        content: read.content,
        host: input.host,
        depth: depth + 1,
        stack: nextStack,
        imports: nextImports,
        budget,
      })
      if (nested.type === "unavailable") return nested
      budget.remaining -= read.content.length
      for (const item of nested.imports) imports.add(item)
      output.push(nested.content.replace(/\r?\n$/, ""))
    }

    return { type: "expanded", content: output.join("\n"), imports: [...imports] }
  })
