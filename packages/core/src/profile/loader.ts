export * as ProfileLoader from "./loader.js"

import { FSUtil } from "@opencode/util/fs-util"
import { parse, type ParseError } from "jsonc-parser"
import { Effect, Result, SchemaIssue, SchemaParser } from "effect"
import path from "path"
import { ProfileDefault } from "./default.js"
import { ProfileDiagnostics } from "./diagnostics.js"
import { Block, Branch, File } from "./schema.js"
import type { Diagnostic } from "./diagnostics.js"
import type { Resolved, ResolvedBlock, ResolvedBranch } from "./schema.js"

export interface LoadResult {
  readonly profiles: ReadonlyArray<Resolved>
  readonly diagnostics: ReadonlyArray<Diagnostic>
}

const decodeFile = SchemaParser.decodeUnknownResult(File)
const formatIssue = SchemaIssue.makeFormatterDefault()
const manifestName = "profile.jsonc"
/** Profile and block ids become segments of `profile/<profileId>/<blockId>`, an Instruction.Key. */
const idPattern = /^[a-z0-9][a-z0-9._-]*$/

/** Resolves a `prompt-file` path inside `directory`, rejecting absolute paths and traversal. */
export function resolvePromptFile(directory: string, relative: string): string | undefined {
  if (relative.length === 0 || relative.includes("\0")) return
  if (path.isAbsolute(relative) || path.posix.isAbsolute(relative) || path.win32.isAbsolute(relative)) return
  if (/^[A-Za-z]:/.test(relative)) return
  const segments = relative.split(/[\\/]+/)
  if (segments.some((segment) => segment === "..")) return
  const root = path.resolve(directory)
  const resolved = path.resolve(root, relative)
  if (!FSUtil.contains(root, resolved)) return
  return resolved
}

function promptSource(
  source: { readonly prompt?: string; readonly "prompt-file"?: string },
  directory: string,
  manifestPath: string,
  diagnostics: Diagnostic[],
  blockId: string,
): boolean {
  const hasInline = source.prompt !== undefined
  const hasFile = source["prompt-file"] !== undefined
  if (hasInline === hasFile) {
    diagnostics.push(
      ProfileDiagnostics.error(
        "prompt-source",
        hasInline
          ? `Block "${blockId}" must set either prompt or prompt-file, not both`
          : `Block "${blockId}" must set either prompt or prompt-file`,
        { path: manifestPath, blockId },
      ),
    )
    return false
  }
  if (hasFile && resolvePromptFile(directory, source["prompt-file"]!) === undefined) {
    diagnostics.push(
      ProfileDiagnostics.error(
        "prompt-file-path",
        `Block "${blockId}" has an invalid prompt-file path "${source["prompt-file"]}"`,
        { path: manifestPath, blockId },
      ),
    )
    return false
  }
  return true
}

function validateBlocks(
  blocks: ReadonlyArray<Block>,
  directory: string,
  manifestPath: string,
  diagnostics: Diagnostic[],
  ids: Set<string>,
): boolean {
  let ok = true
  for (const block of blocks) {
    if (!idPattern.test(block.id)) {
      diagnostics.push(
        ProfileDiagnostics.error(
          "invalid-id",
          `Invalid block id "${block.id}"; ids must match ${idPattern}`,
          { path: manifestPath, blockId: block.id },
        ),
      )
      ok = false
    }
    if (ids.has(block.id)) {
      diagnostics.push(
        ProfileDiagnostics.error("duplicate-block-id", `Duplicate block id "${block.id}"`, {
          path: manifestPath,
          blockId: block.id,
        }),
      )
      ok = false
    } else {
      ids.add(block.id)
    }
    const blockType = block.type
    if (blockType === "prompt") {
      if (!promptSource(block, directory, manifestPath, diagnostics, block.id)) ok = false
    } else if (blockType === "alternatives") {
      if (block.prompt !== undefined || block["prompt-file"] !== undefined) {
        diagnostics.push(
          ProfileDiagnostics.error(
            "prompt-source",
            `Alternatives block "${block.id}" must use branches, not prompt or prompt-file`,
            { path: manifestPath, blockId: block.id },
          ),
        )
        ok = false
      }
      const branches = block.branches ?? []
      if (branches.length === 0) {
        diagnostics.push(
          ProfileDiagnostics.error(
            "prompt-source",
            `Alternatives block "${block.id}" must have at least one branch`,
            { path: manifestPath, blockId: block.id },
          ),
        )
        ok = false
      }
      for (const [index, branch] of branches.entries()) {
        if (!promptSource(branch, directory, manifestPath, diagnostics, `${block.id}#${index}`)) ok = false
      }
    } else if (block.prompt !== undefined || block["prompt-file"] !== undefined) {
      diagnostics.push(
        ProfileDiagnostics.error(
          "prompt-source",
          `Block "${block.id}" of type "${blockType}" cannot set prompt or prompt-file`,
          { path: manifestPath, blockId: block.id },
        ),
      )
      ok = false
    }
    if (block.children !== undefined) {
      const names = new Set<string>()
      for (const child of block.children) {
        if (names.has(child.name)) {
          diagnostics.push(
            ProfileDiagnostics.error(
              "duplicate-child-name",
              `Duplicate child name "${child.name}" under block "${block.id}"`,
              { path: manifestPath, blockId: block.id },
            ),
          )
          ok = false
          continue
        }
        names.add(child.name)
      }
      if (!validateBlocks(block.children, directory, manifestPath, diagnostics, ids)) ok = false
    }
  }
  return ok
}

const decodeBranch = Effect.fnUntraced(function* (
  branch: Branch,
  directory: string,
  fs: FSUtil.Interface,
  manifestPath: string,
  diagnostics: Diagnostic[],
  blockId: string,
  state: { ok: boolean },
): Effect.fn.Return<ResolvedBranch> {
  const file = branch["prompt-file"]
  if (file === undefined) return { ...(branch.condition ? { condition: branch.condition } : {}), prompt: branch.prompt ?? "" }
  const resolved = resolvePromptFile(directory, file)
  if (resolved === undefined) {
    state.ok = false
    return { ...(branch.condition ? { condition: branch.condition } : {}), prompt: "", promptFile: file }
  }
  const canonical = yield* fs.resolve(resolved).pipe(Effect.orElseSucceed(() => resolved))
  if (!FSUtil.contains(yield* fs.resolve(directory), canonical)) {
    state.ok = false
    diagnostics.push(
      ProfileDiagnostics.error("prompt-file-path", `Block "${blockId}" prompt-file escapes the profile directory`, {
        path: manifestPath,
        blockId,
      }),
    )
    return { ...(branch.condition ? { condition: branch.condition } : {}), prompt: "", promptFile: file }
  }
  const text = yield* fs.readFileStringSafe(canonical).pipe(Effect.orElseSucceed(() => undefined))
  if (text === undefined) {
    state.ok = false
    diagnostics.push(
      ProfileDiagnostics.error("prompt-file-missing", `Block "${blockId}" prompt-file not found: ${file}`, {
        path: manifestPath,
        blockId,
      }),
    )
    return { ...(branch.condition ? { condition: branch.condition } : {}), prompt: "", promptFile: file }
  }
  return { ...(branch.condition ? { condition: branch.condition } : {}), prompt: text, promptFile: file }
})

const resolveBlock = Effect.fnUntraced(function* (
  block: Block,
  directory: string,
  fs: FSUtil.Interface,
  manifestPath: string,
  diagnostics: Diagnostic[],
  state: { ok: boolean },
): Effect.fn.Return<ResolvedBlock> {
  let text = block.prompt
  const file = block["prompt-file"]
  if (file !== undefined) {
    const resolved = resolvePromptFile(directory, file)
    if (resolved === undefined) {
      state.ok = false
      text = ""
    } else {
      const canonical = yield* fs.resolve(resolved).pipe(Effect.orElseSucceed(() => resolved))
      if (!FSUtil.contains(yield* fs.resolve(directory), canonical)) {
        state.ok = false
        diagnostics.push(
          ProfileDiagnostics.error(
            "prompt-file-path",
            `Block "${block.id}" prompt-file escapes the profile directory`,
            { path: manifestPath, blockId: block.id },
          ),
        )
        text = ""
      } else {
        const content = yield* fs.readFileStringSafe(canonical).pipe(Effect.orElseSucceed(() => undefined))
        if (content === undefined) {
          state.ok = false
          diagnostics.push(
            ProfileDiagnostics.error("prompt-file-missing", `Block "${block.id}" prompt-file not found: ${file}`, {
              path: manifestPath,
              blockId: block.id,
            }),
          )
          text = ""
        } else {
          text = content
        }
      }
    }
  }
  const children =
    block.children === undefined
      ? undefined
      : yield* Effect.forEach(block.children, (child) =>
          resolveBlock(child, directory, fs, manifestPath, diagnostics, state),
        )
  const branches =
    block.branches === undefined
      ? undefined
      : yield* Effect.forEach(block.branches, (branch, index) =>
          decodeBranch(branch, directory, fs, manifestPath, diagnostics, `${block.id}#${index}`, state),
        )
  return {
    id: block.id,
    name: block.name,
    type: block.type,
    ...(block.enabled === undefined ? {} : { enabled: block.enabled }),
    ...(block.condition === undefined ? {} : { condition: block.condition }),
    ...(block.mode === undefined ? {} : { mode: block.mode }),
    ...(text === undefined ? {} : { prompt: text }),
    ...(file === undefined ? {} : { promptFile: file }),
    ...(children === undefined ? {} : { children }),
    ...(branches === undefined ? {} : { branches }),
  }
})

const loadProfile = Effect.fnUntraced(function* (
  fs: FSUtil.Interface,
  id: string,
  directory: string,
  manifestPath: string,
  diagnostics: Diagnostic[],
) {
  const source = yield* fs.readFileStringSafe(manifestPath).pipe(Effect.orElseSucceed(() => undefined))
  if (source === undefined) return undefined
  if (!idPattern.test(id)) {
    diagnostics.push(
      ProfileDiagnostics.error(
        "invalid-id",
        `Invalid profile id "${id}"; profile directory names must match ${idPattern}`,
        { path: manifestPath },
      ),
    )
    return undefined
  }
  const errors: ParseError[] = []
  const parsed: unknown = parse(source, errors, { allowTrailingComma: true })
  if (errors.length > 0) {
    const first = errors[0]!
    diagnostics.push(
      ProfileDiagnostics.error("invalid-json", `Invalid JSONC at offset ${first.offset}: ${first.error}`, {
        path: manifestPath,
      }),
    )
    return undefined
  }
  const decoded = decodeFile(parsed, { errors: "all", onExcessProperty: "ignore" })
  if (Result.isFailure(decoded)) {
    diagnostics.push(
      ProfileDiagnostics.error("invalid-profile", formatIssue(decoded.failure), { path: manifestPath }),
    )
    return undefined
  }
  const file = decoded.success
  if (!validateBlocks(file.blocks, directory, manifestPath, diagnostics, new Set())) return undefined
  const state = { ok: true }
  const blocks = yield* Effect.forEach(file.blocks, (block) =>
    resolveBlock(block, directory, fs, manifestPath, diagnostics, state),
  )
  if (!state.ok) return undefined
  return {
    id,
    name: file.name,
    ...(file.description === undefined ? {} : { description: file.description }),
    ...(file.mode === undefined ? {} : { mode: file.mode }),
    ...(file.hidden === undefined ? {} : { hidden: file.hidden }),
    ...(file.color === undefined ? {} : { color: file.color }),
    ...(file.permissions === undefined ? {} : { permissions: file.permissions }),
    blocks,
    ...(file.triggers === undefined ? {} : { triggers: file.triggers }),
    ...(file.plugins === undefined ? {} : { plugins: file.plugins }),
    directory,
  } satisfies Resolved
})

/** Loads profiles from `<root>/<id>/profile.jsonc` directories. */
export const loadWith = Effect.fn("Profile.loadWith")(function* (fs: FSUtil.Interface, roots: ReadonlyArray<string>) {
  const diagnostics: Diagnostic[] = []
  const profiles = new Map<string, Resolved>()
  for (const root of roots) {
    const entries = yield* fs.readDirectoryEntries(root).pipe(Effect.orElseSucceed(() => []))
    const sorted = entries.toSorted((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const entry of sorted) {
      if (entry.type === "File") continue
      const target = path.join(root, entry.name)
      if (entry.type === "SymbolicLink" && !(yield* fs.isDir(target))) continue
      if (entry.name === ProfileDefault.ID) {
        diagnostics.push(
          ProfileDiagnostics.error(
            "invalid-profile",
            `Profile id "${ProfileDefault.ID}" is reserved for the built-in profile`,
            { path: path.join(root, entry.name) },
          ),
        )
        continue
      }
      const directory = yield* fs.resolve(target).pipe(Effect.orElseSucceed(() => path.resolve(target)))
      const manifestPath = path.join(directory, manifestName)
      const profile = yield* loadProfile(fs, entry.name, directory, manifestPath, diagnostics)
      if (profile === undefined) continue
      if (profiles.has(entry.name)) {
        diagnostics.push(
          ProfileDiagnostics.warning("duplicate-profile", `Profile "${entry.name}" is defined in more than one root; the later root wins`, {
            path: manifestPath,
          }),
        )
      }
      profiles.set(entry.name, profile)
    }
  }
  return {
    profiles: Array.from(profiles.values()).toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    diagnostics,
  } satisfies LoadResult
})

export const load = Effect.fn("Profile.load")(function* (roots: ReadonlyArray<string>) {
  const fs = yield* FSUtil.Service
  return yield* loadWith(fs, roots)
})
