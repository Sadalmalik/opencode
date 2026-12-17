export * as Profile from "./index.js"

import { ProfileCondition } from "./condition.js"
import { ProfileDefault } from "./default.js"
import { ProfileLoader } from "./loader.js"
import { ProfileRender } from "./render.js"

export * as Schema from "./schema.js"
export * as Condition from "./condition.js"
export * as Loader from "./loader.js"
export * as Render from "./render.js"
export * as Default from "./default.js"
export { Service, node } from "./service.js"
export { Plugin } from "./plugin.js"

export const defaultID = ProfileDefault.ID
export const defaultProfile = ProfileDefault.profile
export const evaluate = ProfileCondition.evaluate
export const load = ProfileLoader.load
export const render = ProfileRender.render
export const instructions = ProfileRender.instructions
export const sources = ProfileRender.sources
export const removedSources = ProfileRender.removedSources
export const sourceKey = ProfileRender.sourceKey

export type { LoadResult } from "./loader.js"
export type { RenderContext, ConditionResult, BlockStatus, RenderedBlock, RenderResult } from "./render.js"
export type { Resolved, ResolvedBlock, ResolvedBranch, Condition as ConditionValue } from "./schema.js"
export type { Diagnostic } from "./diagnostics.js"
