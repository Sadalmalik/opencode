export * as ProfileDefault from "./default.js"

import type { Agent } from "@opencode/schema/agent"
import { SessionSystemPrompt } from "../session/system-prompt.js"
import type { Resolved } from "./schema.js"

/**
 * Built-in read-only profile. It is not rendered through the generic block renderer: normal
 * agents keep using the existing context assembly (base harness prompt, OptimizePlugin hooks,
 * `core/system` / `agent/<id>` keys, and the instruction pipeline including `core/agent`).
 */
export const ID = "default"

export const profile: Resolved = {
  id: ID,
  name: "Default",
  description: "Built-in profile reproducing the standard OpenCode context assembly.",
  builtIn: true,
  blocks: [],
}

export interface SystemInput {
  readonly agent: Pick<Agent.Info, "id" | "system">
  readonly tools: ReadonlyArray<string>
}

export interface SystemRendered {
  readonly key: string
  readonly text: string
}

/** The default base system prompt part, matching `SessionModelRequest.baseTranscript`. */
export function system(input: SystemInput): SystemRendered {
  if (input.agent.system) return { key: `agent/${input.agent.id}`, text: input.agent.system }
  return { key: "core/system", text: SessionSystemPrompt.make([...input.tools]) }
}
