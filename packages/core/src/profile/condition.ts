export * as ProfileCondition from "./condition.js"

import type { Permission } from "@opencode/schema/permission"
import { PermissionPolicy } from "../permission/policy.js"
import type { Condition, ModelMatch, PermissionMatch, AgentMatch, EnvMatch } from "./schema.js"

export interface ModelContext {
  readonly id: string
  readonly family?: string
  readonly provider?: string
}

export interface EnvContext {
  readonly local?: boolean
  readonly git?: boolean
  readonly platform?: string
  readonly cwd?: string
}

export interface AgentContext {
  readonly id?: string
  readonly hasSystem?: boolean
  readonly permissions?: Permission.Ruleset
}

export interface Context {
  readonly flags?: ReadonlySet<string>
  readonly tools?: ReadonlySet<string>
  readonly model?: ModelContext
  readonly env?: EnvContext
  readonly agent?: AgentContext
}

export interface Result {
  readonly included: boolean
  readonly reason: string
}

const ok = (included: boolean, reason: string): Result => ({ included, reason })

const same = (left: string | undefined, right: string | undefined) =>
  left !== undefined && right !== undefined && left.toLowerCase() === right.toLowerCase()

export function evaluate(condition: Condition, context: Context = {}): Result {
  if ("all" in condition) {
    const results = condition.all.map((item) => evaluate(item, context))
    const included = results.every((item) => item.included)
    const detail = results.length === 0 ? "empty" : results.map((item) => item.reason).join("; ")
    return ok(included, `all: ${detail}`)
  }
  if ("any" in condition) {
    const results = condition.any.map((item) => evaluate(item, context))
    const included = results.some((item) => item.included)
    const detail = results.length === 0 ? "empty" : results.map((item) => item.reason).join("; ")
    return ok(included, `any: ${detail}`)
  }
  if ("not" in condition) {
    const result = evaluate(condition.not, context)
    return ok(!result.included, `not: ${result.reason}`)
  }
  if ("flag" in condition) {
    const included = context.flags?.has(condition.flag) ?? false
    return ok(included, `flag "${condition.flag}" is ${included ? "enabled" : "disabled"}`)
  }
  if ("tool" in condition) {
    const included = context.tools?.has(condition.tool) ?? false
    return ok(included, `tool "${condition.tool}" is ${included ? "available" : "unavailable"}`)
  }
  if ("model" in condition) return evaluateModel(condition.model, context)
  if ("env" in condition) return evaluateEnv(condition.env, context)
  if ("agent" in condition) return evaluateAgent(condition.agent, context)
  return ok(false, "unsupported condition")
}

function evaluateModel(match: ModelMatch, context: Context): Result {
  if (!context.model) return ok(false, "model is unavailable")
  const checks: Array<[string, string | undefined, string | undefined]> = [
    ["id", match.id, context.model.id],
    ["family", match.family, context.model.family],
    ["provider", match.provider, context.model.provider],
  ]
  const active = checks.filter(([, expected]) => expected !== undefined)
  if (active.length === 0) return ok(true, "model matches any")
  const failures = active
    .filter(([, expected, actual]) => !same(expected, actual))
    .map(([field, expected, actual]) => `model ${field} "${expected}" does not match "${actual ?? "none"}"`)
  if (failures.length > 0) return ok(false, failures.join("; "))
  return ok(
    true,
    `model matches ${active.map(([field, expected]) => `${field} "${expected}"`).join(", ")}`,
  )
}

function evaluateEnv(match: EnvMatch, context: Context): Result {
  if (!context.env) return ok(false, "environment is unavailable")
  const failures: string[] = []
  const parts: string[] = []
  if (match.local !== undefined) {
    const actual = context.env.local
    parts.push(`env local is ${actual ?? "unknown"}`)
    if (actual !== match.local) failures.push(`env local is ${actual ?? "unknown"} (expected ${match.local})`)
  }
  if (match.git !== undefined) {
    const actual = context.env.git
    parts.push(`env git is ${actual ?? "unknown"}`)
    if (actual !== match.git) failures.push(`env git is ${actual ?? "unknown"} (expected ${match.git})`)
  }
  if (match.platform !== undefined) {
    const actual = context.env.platform
    parts.push(`env platform is "${actual ?? "unknown"}"`)
    if (!same(actual, match.platform)) failures.push(`env platform is "${actual ?? "unknown"}" (expected "${match.platform}")`)
  }
  if (match.cwd !== undefined) {
    const actual = context.env.cwd
    parts.push(`env cwd is "${actual ?? "unknown"}"`)
    if (!same(actual, match.cwd)) failures.push(`env cwd is "${actual ?? "unknown"}" (expected "${match.cwd}")`)
  }
  if (parts.length === 0) return ok(true, "env matches any")
  if (failures.length > 0) return ok(false, failures.join("; "))
  return ok(true, parts.join("; "))
}

function evaluateAgent(match: AgentMatch, context: Context): Result {
  if (!context.agent) return ok(false, "agent is unavailable")
  const failures: string[] = []
  const parts: string[] = []
  if (match.id !== undefined) {
    const actual = context.agent.id
    parts.push(`agent id is "${actual ?? "unknown"}"`)
    if (actual !== match.id) failures.push(`agent id is "${actual ?? "unknown"}" (expected "${match.id}")`)
  }
  if (match.hasSystem !== undefined) {
    const actual = context.agent.hasSystem
    parts.push(`agent hasSystem is ${actual ?? "unknown"}`)
    if (actual !== match.hasSystem)
      failures.push(`agent hasSystem is ${actual ?? "unknown"} (expected ${match.hasSystem})`)
  }
  if (match.permission !== undefined) {
    const result = evaluatePermission(match.permission, context.agent)
    parts.push(result.reason)
    if (!result.included) failures.push(result.reason)
  }
  if (parts.length === 0) return ok(true, "agent matches any")
  if (failures.length > 0) return ok(false, failures.join("; "))
  return ok(true, parts.join("; "))
}

function evaluatePermission(match: PermissionMatch, agent: AgentContext): Result {
  const action = match.action
  const resource = match.resource ?? "*"
  const expected = match.effect ?? "allow"
  const rules = agent.permissions ?? []
  const actual = PermissionPolicy.evaluate(PermissionPolicy.fromRules(rules), action, resource).effect
  const included = actual === expected
  const reason = `agent permission ${action} on "${resource}" is ${actual} (expected ${expected})`
  return ok(included, reason)
}
