export * as ProfileSchema from "./schema.js"

import { Permission } from "@opencode/schema/permission"
import { Schema } from "effect"
import { optional } from "../schema.js"

export const Mode = Schema.Literals(["subagent", "primary", "all"])
export type Mode = typeof Mode.Type

export const InsertMode = Schema.Literals(["substitute", "append", "after-first-line", "replace"])
export type InsertMode = typeof InsertMode.Type

export const BlockType = Schema.Literals([
  "prompt",
  "alternatives",
  "instructions",
  "generated",
  "tools",
  "messages",
  "trigger",
])
export type BlockType = typeof BlockType.Type

export interface ModelMatch extends Schema.Schema.Type<typeof ModelMatch> {}
export const ModelMatch = Schema.Struct({
  id: optional(Schema.String),
  family: optional(Schema.String),
  provider: optional(Schema.String),
}).annotate({ identifier: "Profile.ModelMatch" })

export interface PermissionMatch extends Schema.Schema.Type<typeof PermissionMatch> {}
export const PermissionMatch = Schema.Struct({
  action: Schema.String,
  resource: optional(Schema.String),
  effect: optional(Schema.Literals(["allow", "deny", "ask"])),
}).annotate({ identifier: "Profile.PermissionMatch" })

export interface AgentMatch extends Schema.Schema.Type<typeof AgentMatch> {}
export const AgentMatch = Schema.Struct({
  id: optional(Schema.String),
  hasSystem: optional(Schema.Boolean),
  permission: optional(PermissionMatch),
}).annotate({ identifier: "Profile.AgentMatch" })

export interface EnvMatch extends Schema.Schema.Type<typeof EnvMatch> {}
export const EnvMatch = Schema.Struct({
  local: optional(Schema.Boolean),
  git: optional(Schema.Boolean),
  platform: optional(Schema.String),
  cwd: optional(Schema.String),
}).annotate({ identifier: "Profile.EnvMatch" })

export type Condition =
  | { readonly all: ReadonlyArray<Condition> }
  | { readonly any: ReadonlyArray<Condition> }
  | { readonly not: Condition }
  | { readonly flag: string }
  | { readonly tool: string }
  | { readonly model: ModelMatch }
  | { readonly env: EnvMatch }
  | { readonly agent: AgentMatch }

export const Condition: Schema.Codec<Condition> = Schema.suspend((): Schema.Codec<Condition> => ConditionUnion)

const ConditionUnion = Schema.Union([
  Schema.Struct({ all: Schema.Array(Condition) }),
  Schema.Struct({ any: Schema.Array(Condition) }),
  Schema.Struct({ not: Condition }),
  Schema.Struct({ flag: Schema.String }),
  Schema.Struct({ tool: Schema.String }),
  Schema.Struct({ model: ModelMatch }),
  Schema.Struct({ env: EnvMatch }),
  Schema.Struct({ agent: AgentMatch }),
]).annotate({ identifier: "Profile.Condition" })

export interface Branch extends Schema.Schema.Type<typeof Branch> {}
export const Branch = Schema.Struct({
  condition: optional(Condition),
  prompt: optional(Schema.String),
  "prompt-file": optional(Schema.String),
}).annotate({ identifier: "Profile.Branch" })

export interface Block {
  readonly id: string
  readonly name: string
  readonly type: BlockType
  readonly enabled?: boolean
  readonly condition?: Condition
  readonly mode?: InsertMode
  readonly prompt?: string
  readonly "prompt-file"?: string
  readonly children?: ReadonlyArray<Block>
  readonly branches?: ReadonlyArray<Branch>
}

export const Block: Schema.Codec<Block> = Schema.suspend((): Schema.Codec<Block> => BlockStruct)

const BlockStruct: Schema.Codec<Block> = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  type: BlockType,
  enabled: optional(Schema.Boolean),
  condition: optional(Condition),
  mode: optional(InsertMode),
  prompt: optional(Schema.String),
  "prompt-file": optional(Schema.String),
  children: optional(Schema.Array(Block)),
  branches: optional(Schema.Array(Branch)),
}).annotate({ identifier: "Profile.Block" })

export interface File extends Schema.Schema.Type<typeof File> {}
export const File = Schema.Struct({
  version: Schema.Literal(1),
  name: Schema.NonEmptyString,
  description: optional(Schema.String),
  mode: optional(Mode),
  hidden: optional(Schema.Boolean),
  color: optional(Schema.String),
  permissions: optional(Permission.Ruleset),
  blocks: Schema.Array(Block),
  // Reserved for the next stages; accepted so profiles can declare intent without breaking loading.
  triggers: optional(Schema.Array(Schema.Unknown)),
  plugins: optional(Schema.Array(Schema.Unknown)),
}).annotate({ identifier: "Profile.File" })

export interface ResolvedBranch {
  readonly condition?: Condition
  readonly prompt: string
  readonly promptFile?: string
}

export interface ResolvedBlock {
  readonly id: string
  readonly name: string
  readonly type: BlockType
  readonly enabled?: boolean
  readonly condition?: Condition
  readonly mode?: InsertMode
  readonly prompt?: string
  readonly promptFile?: string
  readonly children?: ReadonlyArray<ResolvedBlock>
  readonly branches?: ReadonlyArray<ResolvedBranch>
}

export interface Resolved {
  readonly id: string
  readonly name: string
  readonly description?: string
  readonly mode?: Mode
  readonly hidden?: boolean
  readonly color?: string
  readonly permissions?: Permission.Ruleset
  readonly blocks: ReadonlyArray<ResolvedBlock>
  readonly triggers?: ReadonlyArray<unknown>
  readonly plugins?: ReadonlyArray<unknown>
  readonly directory?: string
  readonly builtIn?: boolean
}
