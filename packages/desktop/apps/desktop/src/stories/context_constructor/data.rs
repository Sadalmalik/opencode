//! Static sample data for the Context Constructor design mockups.

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Accent {
    Blue,
    Amber,
    Violet,
    Teal,
    Gray,
}

pub struct ProfileRow {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub mode: &'static str,
    pub badges: &'static [&'static str],
    pub blocks: u32,
    pub rules: u32,
    pub default: bool,
    pub accent: Accent,
}

pub const PROFILES: &[ProfileRow] = &[
    ProfileRow {
        id: "build",
        name: "Build",
        description: "The default agent. Executes tools based on configured permissions.",
        mode: "primary",
        badges: &["Full access"],
        blocks: 4,
        rules: 5,
        default: true,
        accent: Accent::Blue,
    },
    ProfileRow {
        id: "plan",
        name: "Plan",
        description: "Read-only agent for exploring the codebase and planning work before implementation.",
        mode: "primary",
        badges: &["Read-only", "Plan files"],
        blocks: 3,
        rules: 5,
        default: false,
        accent: Accent::Amber,
    },
    ProfileRow {
        id: "reviewer",
        name: "Reviewer",
        description: "Reviews diffs for regressions, risky patterns, and missing test coverage. Never edits code.",
        mode: "subagent",
        badges: &["Read-only", "Custom"],
        blocks: 3,
        rules: 2,
        default: false,
        accent: Accent::Violet,
    },
    ProfileRow {
        id: "explore",
        name: "Explore",
        description: "Read-only search specialist for broad searches across files, directories, and naming conventions.",
        mode: "subagent",
        badges: &["Read-only", "Built-in"],
        blocks: 1,
        rules: 13,
        default: false,
        accent: Accent::Teal,
    },
];

pub const SERVICE_PROFILES: &[ProfileRow] = &[
    ProfileRow {
        id: "compaction",
        name: "Compaction",
        description: "Compacts long sessions into a handoff summary before the context window fills.",
        mode: "primary",
        badges: &["Hidden", "No prompt"],
        blocks: 0,
        rules: 0,
        default: false,
        accent: Accent::Gray,
    },
    ProfileRow {
        id: "title",
        name: "Title",
        description: "Names conversations for the session list from their first message or recent history.",
        mode: "primary",
        badges: &["Hidden", "System prompt"],
        blocks: 1,
        rules: 1,
        default: false,
        accent: Accent::Gray,
    },
    ProfileRow {
        id: "summary",
        name: "Summary",
        description: "Writes a pull-request style recap of what was done in a conversation.",
        mode: "primary",
        badges: &["Hidden", "System prompt"],
        blocks: 1,
        rules: 1,
        default: false,
        accent: Accent::Gray,
    },
];

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Effect {
    Allow,
    Deny,
    Ask,
}

pub struct RuleRow {
    pub action: &'static str,
    pub resource: &'static str,
    pub effect: Effect,
    pub source: &'static str,
    pub note: &'static str,
}

pub const BUILD_RULES: &[RuleRow] = &[
    RuleRow { action: "*", resource: "*", effect: Effect::Allow, source: "base", note: "All tools unless narrowed below" },
    RuleRow { action: "read", resource: "*.env", effect: Effect::Ask, source: "global", note: "Confirm before reading secret files" },
    RuleRow { action: "read", resource: "*.env.*", effect: Effect::Ask, source: "global", note: "Confirm before reading secret files" },
    RuleRow { action: "read", resource: "*.env.example", effect: Effect::Allow, source: "global", note: "Template files are safe to read" },
    RuleRow { action: "question", resource: "*", effect: Effect::Allow, source: "profile", note: "Ask the user for decisions" },
];

pub const PLAN_RULES: &[RuleRow] = &[
    RuleRow { action: "*", resource: "*", effect: Effect::Allow, source: "base", note: "All tools unless narrowed below" },
    RuleRow { action: "read", resource: "*.env", effect: Effect::Ask, source: "global", note: "Confirm before reading secret files" },
    RuleRow { action: "question", resource: "*", effect: Effect::Allow, source: "profile", note: "Ask the user for decisions" },
    RuleRow { action: "edit", resource: "*", effect: Effect::Deny, source: "profile", note: "Plan mode does not edit files" },
    RuleRow { action: "edit", resource: "~/.opencode/plan/*", effect: Effect::Allow, source: "profile", note: "Only plan files are writable" },
];

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum ToolAccess {
    Allowed,
    Restricted,
    Denied,
}

pub struct ToolRow {
    pub name: &'static str,
    pub access: ToolAccess,
}

const fn tool(name: &'static str, access: ToolAccess) -> ToolRow {
    ToolRow { name, access }
}

use ToolAccess::{Allowed, Denied, Restricted};

pub const BUILD_TOOLS: &[ToolRow] = &[
    tool("read", Allowed),
    tool("glob", Allowed),
    tool("grep", Allowed),
    tool("shell", Allowed),
    tool("edit", Allowed),
    tool("write", Allowed),
    tool("patch", Allowed),
    tool("webfetch", Allowed),
    tool("websearch", Allowed),
    tool("question", Allowed),
    tool("execute", Allowed),
    tool("subagent", Allowed),
];

pub const PLAN_TOOLS: &[ToolRow] = &[
    tool("read", Allowed),
    tool("glob", Allowed),
    tool("grep", Allowed),
    tool("shell", Allowed),
    tool("webfetch", Allowed),
    tool("websearch", Allowed),
    tool("question", Allowed),
    tool("edit", Restricted),
    tool("write", Denied),
    tool("patch", Denied),
    tool("execute", Denied),
    tool("subagent", Denied),
];

pub struct BranchNode {
    pub label: &'static str,
    pub condition: Option<&'static str>,
    pub prompt: &'static str,
    pub active: bool,
    pub reason: &'static str,
}

pub struct BlockNode {
    pub name: &'static str,
    pub kind: &'static str,
    pub mode: Option<&'static str>,
    pub condition: Option<&'static str>,
    pub enabled: bool,
    pub active: bool,
    pub reason: &'static str,
    pub detail: Option<&'static str>,
    pub prompt: Option<&'static str>,
    pub children: &'static [BlockNode],
    pub branches: &'static [BranchNode],
}

const fn leaf(
    name: &'static str,
    mode: &'static str,
    condition: Option<&'static str>,
    active: bool,
    reason: &'static str,
    prompt: &'static str,
) -> BlockNode {
    BlockNode {
        name,
        kind: "prompt",
        mode: Some(mode),
        condition,
        enabled: true,
        active,
        reason,
        detail: None,
        prompt: Some(prompt),
        children: &[],
        branches: &[],
    }
}

pub const BUILD_BLOCKS: &[BlockNode] = &[
    BlockNode {
        name: "Build prompt",
        kind: "prompt",
        mode: None,
        condition: None,
        enabled: true,
        active: true,
        reason: "enabled · rendered as 1,840 chars",
        detail: Some("4 child blocks"),
        prompt: None,
        branches: &[],
        children: &[
            leaf(
                "Role & harness",
                "substitute",
                None,
                true,
                "enabled · referenced as ${role}",
                "You are an AI agent running in OpenCode, a coding agent harness.",
            ),
            leaf(
                "Tool guidance",
                "append",
                Some("tool \"shell\""),
                true,
                "tool \"shell\" is available",
                "Prefer dedicated tools over shell commands; fall back to the shell when a tool cannot do what you need.",
            ),
            leaf(
                "Tool notes",
                "after-first-line",
                Some("env git = true"),
                true,
                "env git is true",
                "Inserted after the first line of the prompt: keep the working tree clean and run focused checks.",
            ),
            leaf(
                "Compact fallback",
                "replace",
                Some("model family = \"gpt\""),
                false,
                "model family \"gpt\" does not match \"claude\"",
                "Use terse one-paragraph guidance for GPT models.",
            ),
        ],
    },
    BlockNode {
        name: "Execution style",
        kind: "alternatives",
        mode: None,
        condition: None,
        enabled: true,
        active: true,
        reason: "evaluated branches",
        detail: Some("IF / ELSE"),
        prompt: None,
        children: &[],
        branches: &[
            BranchNode {
                label: "IF",
                condition: Some("flag \"full_codemode\""),
                prompt: "Batch independent reads, searches, and shell calls in one execute script.",
                active: true,
                reason: "matched · flag \"full_codemode\" is enabled",
            },
            BranchNode {
                label: "ELSE",
                condition: None,
                prompt: "Use the direct read, grep, glob, and shell tools.",
                active: false,
                reason: "skipped · earlier branch matched",
            },
        ],
    },
    BlockNode {
        name: "Repo rules",
        kind: "prompt",
        mode: Some("append"),
        condition: Some("any: env git = true · tool \"read\""),
        enabled: true,
        active: true,
        reason: "any: tool \"read\" is available",
        detail: Some("2 child blocks · AGENTS.md"),
        prompt: None,
        branches: &[],
        children: &[
            leaf(
                "AGENTS.md",
                "append",
                None,
                true,
                "enabled · 6,204 chars from repo root",
                "Additional project instructions from AGENTS.md apply to this workspace.",
            ),
            leaf(
                "Package manager hint",
                "substitute",
                Some("tool \"shell\""),
                true,
                "tool \"shell\" is available",
                "Use bun for scripts and package commands.",
            ),
        ],
    },
    BlockNode {
        name: "Available tools",
        kind: "tools",
        mode: None,
        condition: Some("agent id = \"build\""),
        enabled: false,
        active: false,
        reason: "disabled",
        detail: Some("Reserved block type · tools list"),
        prompt: None,
        children: &[],
        branches: &[],
    },
    BlockNode {
        name: "Project files",
        kind: "instructions",
        mode: None,
        condition: Some("env git = true"),
        enabled: true,
        active: false,
        reason: "unsupported block type \"instructions\" in this version",
        detail: Some("Reserved for a later stage · AGENTS.md, CLAUDE.md"),
        prompt: None,
        children: &[],
        branches: &[],
    },
];

pub const PLAN_BLOCKS: &[BlockNode] = &[
    BlockNode {
        name: "Plan mode",
        kind: "prompt",
        mode: None,
        condition: None,
        enabled: true,
        active: true,
        reason: "enabled · rendered as 509 chars",
        detail: Some("1 child block"),
        prompt: None,
        branches: &[],
        children: &[leaf(
            "Plan directory",
            "substitute",
            None,
            true,
            "enabled · referenced as ${plan_dir}",
            "Write plan files only in ~/.opencode/plan.",
        )],
    },
    BlockNode {
        name: "Question guidance",
        kind: "prompt",
        mode: Some("append"),
        condition: Some("tool \"question\""),
        enabled: true,
        active: true,
        reason: "tool \"question\" is available",
        detail: Some("Appended after the plan instructions"),
        prompt: None,
        branches: &[],
        children: &[],
    },
    BlockNode {
        name: "Implementation guard",
        kind: "prompt",
        mode: Some("replace"),
        condition: Some("flag \"implement\""),
        enabled: true,
        active: false,
        reason: "flag \"implement\" is disabled",
        detail: None,
        prompt: None,
        branches: &[],
        children: &[],
    },
];

pub struct TriggerRow {
    pub event: &'static str,
    pub condition: Option<&'static str>,
    pub reaction: &'static str,
    pub enabled: bool,
    pub active: bool,
    pub reason: &'static str,
}

pub const BUILD_TRIGGERS: &[TriggerRow] = &[
    TriggerRow {
        event: "session.start",
        condition: None,
        reaction: "Append session date and workspace directory",
        enabled: true,
        active: true,
        reason: "enabled",
    },
    TriggerRow {
        event: "session.start",
        condition: Some("env git = true"),
        reaction: "Inject repo instructions and AGENTS.md",
        enabled: true,
        active: false,
        reason: "env git is false",
    },
    TriggerRow {
        event: "agent.switch",
        condition: None,
        reaction: "Emit the unselected notice when leaving Plan",
        enabled: true,
        active: true,
        reason: "enabled",
    },
    TriggerRow {
        event: "model.changed",
        condition: Some("model family changes"),
        reaction: "Re-evaluate alternatives and model-specific blocks",
        enabled: true,
        active: true,
        reason: "enabled",
    },
    TriggerRow {
        event: "tool.error(edit)",
        condition: None,
        reaction: "Rewrite permission errors to mention the plan folder",
        enabled: false,
        active: false,
        reason: "disabled · Plan profile only",
    },
];

pub const PLAN_TRIGGERS: &[TriggerRow] = &[
    TriggerRow {
        event: "session.start",
        condition: None,
        reaction: "Append Plan mode instructions",
        enabled: true,
        active: true,
        reason: "enabled",
    },
    TriggerRow {
        event: "agent.switch",
        condition: None,
        reaction: "Emit the unselected notice when leaving Plan",
        enabled: true,
        active: true,
        reason: "enabled",
    },
    TriggerRow {
        event: "tool.error(edit)",
        condition: None,
        reaction: "Rewrite permission errors to mention the plan folder",
        enabled: true,
        active: true,
        reason: "enabled",
    },
];

pub struct PluginRow {
    pub name: &'static str,
    pub description: &'static str,
    pub enabled: bool,
}

pub const PLUGINS: &[PluginRow] = &[
    PluginRow {
        name: "core/system",
        description: "Base harness prompt assembled for the active tools",
        enabled: true,
    },
    PluginRow {
        name: "profile/blocks",
        description: "Render context blocks in profile order",
        enabled: true,
    },
    PluginRow {
        name: "plugin/optimize",
        description: "Trim duplicated instructions before the request is sent",
        enabled: true,
    },
    PluginRow {
        name: "profile/triggers",
        description: "Evaluate triggers and apply their reactions",
        enabled: true,
    },
    PluginRow {
        name: "plugin/verbosity",
        description: "Add response-style hints to the prompt",
        enabled: false,
    },
];

pub struct ChatBlock {
    pub name: &'static str,
    pub kind: &'static str,
    pub mode: Option<&'static str>,
    pub condition: Option<&'static str>,
    pub depth: u8,
    pub active: bool,
    pub reason: &'static str,
}

pub const CHAT_BLOCKS: &[ChatBlock] = &[
    ChatBlock {
        name: "Build prompt",
        kind: "prompt",
        mode: None,
        condition: None,
        depth: 0,
        active: true,
        reason: "enabled · 1,840 chars",
    },
    ChatBlock {
        name: "Role & harness",
        kind: "prompt",
        mode: Some("substitute"),
        condition: None,
        depth: 1,
        active: true,
        reason: "enabled · referenced as ${role}",
    },
    ChatBlock {
        name: "Tool guidance",
        kind: "prompt",
        mode: Some("append"),
        condition: Some("tool \"shell\""),
        depth: 1,
        active: true,
        reason: "tool \"shell\" is available",
    },
    ChatBlock {
        name: "Compact fallback",
        kind: "prompt",
        mode: Some("replace"),
        condition: Some("model family = \"gpt\""),
        depth: 1,
        active: false,
        reason: "model family \"gpt\" does not match \"claude\"",
    },
    ChatBlock {
        name: "Execution style",
        kind: "alternatives",
        mode: None,
        condition: None,
        depth: 0,
        active: true,
        reason: "matched IF flag \"full_codemode\"",
    },
    ChatBlock {
        name: "Repo rules",
        kind: "prompt",
        mode: Some("append"),
        condition: Some("tool \"read\""),
        depth: 0,
        active: true,
        reason: "tool \"read\" is available",
    },
    ChatBlock {
        name: "Legacy review note",
        kind: "messages",
        mode: None,
        condition: None,
        depth: 0,
        active: false,
        reason: "disabled",
    },
];
