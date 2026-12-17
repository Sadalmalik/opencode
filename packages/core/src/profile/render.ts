export * as ProfileRender from "./render.js"

import { Effect, Schema } from "effect"
import { Instructions } from "../instructions/index.js"
import { ProfileCondition } from "./condition.js"
import { ProfileDiagnostics } from "./diagnostics.js"
import type { Diagnostic } from "./diagnostics.js"
import type { InsertMode, Resolved, ResolvedBlock } from "./schema.js"

export interface RenderContext extends ProfileCondition.Context {}
export type ConditionResult = ProfileCondition.Result

export interface BlockStatus {
  readonly blockId: string
  readonly name: string
  readonly included: boolean
  readonly reason: string
}

export interface RenderedBlock {
  readonly id: string
  readonly name: string
  readonly type: string
  readonly key: string
  readonly text: string
  readonly included: boolean
  readonly reason: string
}

export interface RenderResult {
  readonly blocks: ReadonlyArray<RenderedBlock>
  readonly diagnostics: ReadonlyArray<Diagnostic>
  readonly statuses: ReadonlyArray<BlockStatus>
}

interface Draft {
  readonly included: boolean
  readonly text: string
  readonly reason: string
}

export const sourceKey = (profileId: string, blockId: string) => `profile/${profileId}/${blockId}`

const append = (text: string, rendered: string) => {
  if (rendered.length === 0) return text
  if (text.length === 0) return rendered
  return `${text}\n\n${rendered}`
}

const afterFirstLine = (text: string, rendered: string) => {
  if (rendered.length === 0) return text
  if (text.length === 0) return rendered
  const newline = text.indexOf("\n")
  if (newline === -1) return `${text}\n\n${rendered}`
  const head = text.slice(0, newline)
  const tail = text.slice(newline + 1).replace(/^\n+/, "")
  if (!tail) return `${head}\n\n${rendered}`
  return `${head}\n\n${rendered.trimEnd()}\n\n${tail}`
}

const combine = (text: string, rendered: string, mode: InsertMode) => {
  if (mode === "replace") return rendered
  if (mode === "append") return append(text, rendered)
  if (mode === "after-first-line") return afterFirstLine(text, rendered)
  return text
}

const statusOf = (block: ResolvedBlock, context: RenderContext): { readonly included: boolean; readonly reason: string } => {
  if (block.enabled === false) return { included: false, reason: "disabled" }
  if (block.condition === undefined) return { included: true, reason: "enabled" }
  return ProfileCondition.evaluate(block.condition, context)
}

interface RenderedChild {
  readonly block: ResolvedBlock
  readonly result: Draft
}

function interpolate(
  block: ResolvedBlock,
  template: string,
  children: ReadonlyMap<string, RenderedChild>,
  diagnostics: Diagnostic[],
): string {
  if (!template.includes("${")) return template
  return template.replace(/\$\{([^{}]*)\}/g, (_match, name: string) => {
    const child = children.get(name)
    if (child === undefined) {
      diagnostics.push(
        ProfileDiagnostics.warning(
          "unknown-placeholder",
          `Unknown placeholder "\${${name}}" in block "${block.id}"`,
          { blockId: block.id },
        ),
      )
      return ""
    }
    const mode = child.block.mode ?? "substitute"
    if (mode !== "substitute") {
      diagnostics.push(
        ProfileDiagnostics.warning(
          "non-substitute-placeholder",
          `Placeholder "\${${name}}" in block "${block.id}" refers to block "${name}" with mode "${mode}"; only substitute children can be interpolated`,
          { blockId: block.id },
        ),
      )
      return ""
    }
    if (!child.result.included) {
      diagnostics.push(
        ProfileDiagnostics.warning(
          "inactive-placeholder",
          `Placeholder "\${${name}}" in block "${block.id}" refers to an inactive block "${name}" (${child.result.reason})`,
          { blockId: block.id },
        ),
      )
      return ""
    }
    return child.result.text
  })
}

function renderTemplate(
  block: ResolvedBlock,
  template: string,
  context: RenderContext,
  diagnostics: Diagnostic[],
  statuses: BlockStatus[],
): string {
  const children = (block.children ?? []).map((child) => ({
    block: child,
    result: renderBlock(child, context, diagnostics, statuses),
  }))
  const byName = new Map<string, RenderedChild>(
    children.map(({ block: child, result }) => [child.name, { block: child, result }] as const),
  )
  let text = interpolate(block, template, byName, diagnostics)
  let replaceCount = 0
  for (const { block: child, result } of children) {
    if (!result.included) continue
    const mode = child.mode ?? "substitute"
    if (mode === "substitute") continue
    if (mode === "replace") {
      if (result.text.length === 0) continue
      replaceCount += 1
      text = result.text
      continue
    }
    text = combine(text, result.text, mode)
  }
  if (replaceCount > 1) {
    diagnostics.push(
      ProfileDiagnostics.warning(
        "multiple-replace",
        `Block "${block.id}" has ${replaceCount} active replace children; the last one wins`,
        { blockId: block.id },
      ),
    )
  }
  return text
}

function renderPrompt(
  block: ResolvedBlock,
  context: RenderContext,
  diagnostics: Diagnostic[],
  statuses: BlockStatus[],
): Draft {
  const text = renderTemplate(block, block.prompt ?? "", context, diagnostics, statuses)
  return { included: true, text, reason: "ok" }
}

function renderAlternatives(
  block: ResolvedBlock,
  context: RenderContext,
  diagnostics: Diagnostic[],
  statuses: BlockStatus[],
): Draft {
  for (const branch of block.branches ?? []) {
    const result =
      branch.condition === undefined
        ? { included: true, reason: "else" }
        : ProfileCondition.evaluate(branch.condition, context)
    if (!result.included) continue
    return {
      included: true,
      text: renderTemplate(block, branch.prompt, context, diagnostics, statuses),
      reason: result.reason,
    }
  }
  diagnostics.push(
    ProfileDiagnostics.warning(
      "no-alternative-branch",
      `No alternative branch matched in block "${block.id}"`,
      { blockId: block.id },
    ),
  )
  return { included: false, text: "", reason: "no matching branch" }
}

function renderBlock(
  block: ResolvedBlock,
  context: RenderContext,
  diagnostics: Diagnostic[],
  statuses: BlockStatus[],
): Draft {
  const status = statusOf(block, context)
  statuses.push({
    blockId: block.id,
    name: block.name,
    included: status.included,
    reason: status.reason,
  })
  if (!status.included) return { included: false, text: "", reason: status.reason }
  if (block.type === "prompt") {
    const rendered = renderPrompt(block, context, diagnostics, statuses)
    return { ...rendered, reason: status.reason }
  }
  if (block.type === "alternatives") {
    const rendered = renderAlternatives(block, context, diagnostics, statuses)
    return { ...rendered, reason: rendered.included ? `${status.reason}; ${rendered.reason}` : rendered.reason }
  }
  diagnostics.push(
    ProfileDiagnostics.warning(
      "unsupported-block",
      `Block "${block.id}" has type "${block.type}", which this version does not render yet`,
      { blockId: block.id },
    ),
  )
  return { included: false, text: "", reason: `unsupported block type "${block.type}"` }
}

export function render(profile: Resolved, context: RenderContext = {}): RenderResult {
  const diagnostics: Diagnostic[] = []
  const statuses: BlockStatus[] = []
  const blocks = profile.blocks.map((block): RenderedBlock => {
    const result = renderBlock(block, context, diagnostics, statuses)
    const included = result.included && result.text.length > 0
    const reason = result.included && result.text.length === 0 ? `${result.reason}; empty` : result.reason
    return {
      id: block.id,
      name: block.name,
      type: block.type,
      key: sourceKey(profile.id, block.id),
      text: included ? result.text : "",
      included,
      reason,
    }
  })
  return { blocks, diagnostics, statuses }
}

const codec = Schema.toCodecJson(Schema.String)

/** Instruction sources for the active top-level blocks, compatible with instruction diffing and context usage. */
export function sources(profile: Resolved, result: RenderResult): Instructions.List {
  return result.blocks.flatMap((block) =>
    Instructions.make({
      key: Instructions.Key.make(block.key),
      codec,
      read: Effect.succeed(block.included ? block.text : Instructions.removed),
      render: {
        initial: (text) => text,
        changed: (_previous, current) =>
          `The profile context block "${block.name}" (${block.key}) changed. Its new content supersedes the previous one:\n\n${current}`,
        removed: () =>
          `The profile context block "${block.name}" (${block.key}) no longer applies. Disregard its previous content.`,
      },
    }),
  )
}

/**
 * Removed sources for profile keys that were persisted on a session but are no longer part of the
 * active profile. Instruction diffing only observes present sources, so keys that disappeared when
 * a block/profile was deleted or the session switched profiles need an explicit tombstone to emit
 * a removal update and clear their stored hash.
 */
export function removedSources(keys: Iterable<string>): Instructions.List {
  return [...keys].map(
    (key): Instructions.Source => ({
      key: Instructions.Key.make(key),
      read: Effect.succeed(Instructions.removed),
      // A tombstone is only an update notice: if the old key is still in the stored baseline,
      // renderInitial must skip it instead of re-emitting the removed block's old text.
      initial: () => undefined,
      changed: () => undefined,
      removed: () => `The profile context block "${key}" no longer applies. Disregard its previous content.`,
    }),
  )
}

export function instructions(profile: Resolved, context: RenderContext = {}): Instructions.List {
  return sources(profile, render(profile, context))
}
