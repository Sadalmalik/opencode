import { describe, expect, it } from "bun:test"
import fs from "fs/promises"
import path from "path"
import { Effect, Layer, Option, Stream } from "effect"
import { ToolDefinition } from "@opencode/ai/effect"
import { ChatCompletions } from "@opencode/ai/apis"
import { Agent } from "@opencode/core/agent"
import { Bus } from "@opencode/core/bus"
import { Config } from "@opencode/core/config"
import { Directory } from "@opencode/schema/config"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { Instructions } from "@opencode/core/instructions/index"
import { AgentInstructions } from "@opencode/core/instructions/agent"
import { Permission } from "@opencode/core/permission"
import { Profile } from "@opencode/core/profile/index"
import { ProfilePlugin } from "@opencode/core/profile/plugin"
import { AbsolutePath } from "@opencode/core/schema"
import { SessionModelRequest } from "@opencode/core/session/model-request"
import { SessionRunnerModel } from "@opencode/core/session/runner/model"
import { bucketForSource } from "@opencode/core/session/context-usage-classify"
import { SessionSystemPrompt } from "@opencode/core/session/system-prompt"
import { FSUtil } from "@opencode/util/fs-util"
import { Global } from "@opencode/util/global"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { tmpdirScoped } from "../fixture/tmpdir"
import { testEffect } from "../lib/effect"
import { agentHost, host } from "../plugin/host"
import { languageModel } from "../../../ai/test/lib/model"

const itFs = testEffect(AppNodeBuilder.build(LayerNode.group([FSUtil.node])))
const itPlugin = testEffect(
  Layer.merge(
    AppNodeBuilder.build(LayerNode.group([Agent.node, Bus.node, FSUtil.node, Profile.node])),
    Config.testLayer(),
  ),
)

const writeFile = (filepath: string, content: string) =>
  Effect.promise(async () => {
    await fs.mkdir(path.dirname(filepath), { recursive: true })
    await fs.writeFile(filepath, content, "utf8")
  })

const profilePath = (root: string, id: string, file = "profile.jsonc") => path.join(root, id, file)

describe("Profile loader", () => {
  itFs.effect("loads JSONC profiles, folders, inline prompts and prompt-files", () =>
    Effect.gen(function* () {
      const tmp = yield* tmpdirScoped("profiles-")
      const root = path.join(tmp.path, "profiles")
      yield* writeFile(
        profilePath(root, "reviewer"),
        [
          "{",
          "  // comments and trailing commas are supported",
          '  "version": 1,',
          '  "name": "Reviewer",',
          '  "description": "Reviews code",',
          '  "mode": "primary",',
          '  "color": "#123456",',
          '  "permissions": [{ "action": "edit", "resource": "*", "effect": "deny" }],',
          '  "blocks": [',
          "    {",
          '      "id": "main",',
          '      "name": "Main",',
          '      "type": "prompt",',
          '      "prompt-file": "prompts/main.md",',
          '      "children": [',
          '        { "id": "who", "name": "who", "type": "prompt", "prompt": "the team", "mode": "substitute" }',
          "      ]",
          "    },",
          "  ],",
          '  "triggers": [],',
          '  "plugins": [],',
          "}",
        ].join("\n"),
      )
      yield* writeFile(profilePath(root, "reviewer", "prompts/main.md"), "Hello ${who}")
      yield* writeFile(
        profilePath(root, "inline"),
        JSON.stringify({
          version: 1,
          name: "Inline",
          blocks: [{ id: "only", name: "Only", type: "prompt", prompt: "Inline prompt" }],
        }),
      )
      // A folder without profile.jsonc is ignored.
      yield* Effect.promise(() => fs.mkdir(path.join(root, "empty"), { recursive: true }))

      const result = yield* Profile.load([root])
      expect(result.diagnostics).toEqual([])
      expect(result.profiles.map((profile) => profile.id)).toEqual(["inline", "reviewer"])
      const reviewer = result.profiles.find((profile) => profile.id === "reviewer")!
      expect(reviewer.name).toBe("Reviewer")
      expect(reviewer.description).toBe("Reviews code")
      expect(reviewer.mode).toBe("primary")
      expect(reviewer.color).toBe("#123456")
      expect(reviewer.permissions).toEqual([{ action: "edit", resource: "*", effect: "deny" }])
      expect(reviewer.blocks[0]?.prompt).toBe("Hello ${who}")
      expect(reviewer.blocks[0]?.promptFile).toBe("prompts/main.md")
      expect(reviewer.blocks[0]?.children?.[0]?.prompt).toBe("the team")
      expect(reviewer.triggers).toEqual([])
      expect(reviewer.plugins).toEqual([])
      expect(result.profiles.find((profile) => profile.id === "inline")?.blocks[0]?.prompt).toBe("Inline prompt")
    }),
  )

  itFs.effect("rejects invalid prompt sources, traversal paths and duplicate names", () =>
    Effect.gen(function* () {
      const tmp = yield* tmpdirScoped("profiles-")
      const root = path.join(tmp.path, "profiles")
      const secret = path.join(tmp.path, "secret.md")
      const absolute = path.join(tmp.path, "absolute.md")
      yield* writeFile(secret, "secret")
      yield* writeFile(absolute, "absolute")
      const writeProfile = (id: string, blocks: unknown) =>
        writeFile(
          profilePath(root, id),
          JSON.stringify({ version: 1, name: id, blocks }),
        )

      yield* writeProfile("both", [
        { id: "p", name: "p", type: "prompt", prompt: "inline", "prompt-file": "a.md" },
      ])
      yield* writeProfile("neither", [{ id: "p", name: "p", type: "prompt" }])
      yield* writeProfile("traversal", [
        { id: "p", name: "p", type: "prompt", "prompt-file": "../secret.md" },
      ])
      yield* writeProfile("absolute", [
        { id: "p", name: "p", type: "prompt", "prompt-file": absolute },
      ])
      yield* writeProfile("missing", [
        { id: "p", name: "p", type: "prompt", "prompt-file": "missing.md" },
      ])
      yield* writeProfile("duplicate-names", [
        {
          id: "p",
          name: "p",
          type: "prompt",
          prompt: "ok",
          children: [
            { id: "a", name: "same", type: "prompt", prompt: "A" },
            { id: "b", name: "same", type: "prompt", prompt: "B" },
          ],
        },
      ])
      yield* writeProfile("duplicate-ids", [
        { id: "same", name: "one", type: "prompt", prompt: "1" },
        { id: "same", name: "two", type: "prompt", prompt: "2" },
      ])
      yield* writeFile(profilePath(root, "bad-json"), "{ nope")

      const result = yield* Profile.load([root])
      expect(result.profiles).toEqual([])
      const codes = new Map(result.diagnostics.filter((item) => item.level === "error").map((item) => [item.code, item]))
      const promptSources = result.diagnostics.filter((item) => item.code === "prompt-source")
      expect(promptSources).toHaveLength(2)
      expect(promptSources.map((item) => item.message).join(" ")).toContain("both")
      expect(promptSources.map((item) => item.message).join(" ")).toContain("must set either")
      expect(codes.get("prompt-file-path")?.message).toContain("prompt-file")
      expect(result.diagnostics.filter((item) => item.code === "prompt-file-path")).toHaveLength(2)
      expect(codes.get("prompt-file-missing")?.message).toContain("missing.md")
      expect(codes.get("duplicate-child-name")?.message).toContain("same")
      expect(codes.get("duplicate-block-id")?.message).toContain("same")
      expect(codes.get("invalid-json")?.message).toContain("Invalid JSONC")
    }),
  )

  itFs.effect("rejects profile and block ids that cannot form an Instruction.Key", () =>
    Effect.gen(function* () {
      const tmp = yield* tmpdirScoped("profiles-")
      const root = path.join(tmp.path, "profiles")
      for (const id of ["Demo", "Main", "профиль", "with space"]) {
        yield* writeFile(
          profilePath(root, id),
          JSON.stringify({
            version: 1,
            name: id,
            blocks: [{ id: "main", name: "Main", type: "prompt", prompt: "ok" }],
          }),
        )
      }
      yield* writeFile(
        profilePath(root, "valid"),
        JSON.stringify({
          version: 1,
          name: "Valid",
          blocks: [
            { id: "Bad Block", name: "Bad", type: "prompt", prompt: "no" },
            { id: "ok", name: "Ok", type: "prompt", prompt: "yes", children: [{ id: "Дочерний", name: "child", type: "prompt", prompt: "no" }] },
          ],
        }),
      )

      const result = yield* Profile.load([root])
      expect(result.profiles).toEqual([])
      const invalid = result.diagnostics.filter((item) => item.code === "invalid-id" && item.level === "error")
      expect(invalid).toHaveLength(6)
      expect(invalid.filter((item) => item.path === undefined)).toEqual([])
      expect(invalid.some((item) => item.message.includes('"Demo"'))).toBe(true)
      expect(invalid.some((item) => item.message.includes('"Bad Block"'))).toBe(true)
      expect(invalid.some((item) => item.message.includes('"Дочерний"'))).toBe(true)
      expect(invalid.every((item) => item.message.includes("^[a-z0-9][a-z0-9._-]*$"))).toBe(true)
    }),
  )

  itFs.effect("rejects prompt sources on block types that do not support them", () =>
    Effect.gen(function* () {
      const tmp = yield* tmpdirScoped("profiles-")
      const root = path.join(tmp.path, "profiles")
      const writeProfile = (id: string, blocks: unknown) =>
        writeFile(profilePath(root, id), JSON.stringify({ version: 1, name: id, blocks }))
      yield* writeProfile("instructions-file", [
        { id: "instructions", name: "Instructions", type: "instructions", "prompt-file": "../secret.md" },
      ])
      yield* writeProfile("alternatives-prompt", [
        { id: "choice", name: "Choice", type: "alternatives", prompt: "base", branches: [{ prompt: "branch" }] },
      ])
      yield* writeProfile("alternatives-file", [
        {
          id: "choice",
          name: "Choice",
          type: "alternatives",
          "prompt-file": "base.md",
          branches: [{ prompt: "branch" }],
        },
      ])

      const result = yield* Profile.load([root])
      expect(result.profiles).toEqual([])
      const errors = result.diagnostics.filter((item) => item.code === "prompt-source" && item.level === "error")
      expect(errors).toHaveLength(3)
      expect(errors.map((item) => item.message).join(" ")).toContain('type "instructions"')
      expect(errors.map((item) => item.message).join(" ")).toContain("must use branches")
      expect(result.diagnostics.some((item) => item.code === "prompt-file-path")).toBe(false)
    }),
  )

  itFs.effect("decodes all/any/not/model/env/agent conditions from JSONC", () =>
    Effect.gen(function* () {
      const tmp = yield* tmpdirScoped("profiles-")
      const root = path.join(tmp.path, "profiles")
      const condition: Profile.ConditionValue = {
        all: [
          {
            any: [
              { flag: "full_codemode" },
              { tool: "execute" },
              { not: { model: { id: "Claude-Sonnet-4", family: "claude", provider: "anthropic" } } },
            ],
          },
          { env: { local: true, git: false, platform: "linux", cwd: "/project" } },
          {
            agent: {
              id: "build",
              hasSystem: false,
              permission: { action: "edit", resource: "~/*", effect: "deny" },
            },
          },
        ],
      }
      yield* writeFile(
        profilePath(root, "conditions"),
        [
          "{",
          "  // JSONC condition tree",
          '  "version": 1,',
          '  "name": "Conditions",',
          '  "blocks": [',
          "    {",
          '      "id": "main",',
          '      "name": "Main",',
          '      "type": "prompt",',
          '      "prompt": "Hello",',
          `      "condition": ${JSON.stringify(condition)},`,
          "    },",
          "  ],",
          "}",
        ].join("\n"),
      )

      const result = yield* Profile.load([root])
      expect(result.diagnostics).toEqual([])
      expect(result.profiles[0]?.blocks[0]?.condition).toEqual(condition)
      expect(
        Profile.evaluate(result.profiles[0]!.blocks[0]!.condition!, {
          flags: new Set(),
          tools: new Set(),
          model: { id: "gpt-5", family: "gpt", provider: "openai" },
          env: { local: true, git: false, platform: "linux", cwd: "/project" },
          agent: {
            id: "build",
            hasSystem: false,
            permissions: [{ action: "edit", resource: "~/*", effect: "deny" }],
          },
        }).included,
      ).toBe(true)
    }),
  )
})

describe("Profile conditions", () => {
  const context: Profile.RenderContext = {
    flags: new Set(["full_codemode"]),
    tools: new Set(["execute", "edit"]),
    model: { id: "Claude-Sonnet-4", family: "claude", provider: "anthropic" },
    env: { local: true, git: false, platform: process.platform, cwd: "/project" },
    agent: {
      id: "build",
      hasSystem: false,
      permissions: [
        { action: "edit", resource: "*", effect: "deny" },
        { action: "question", resource: "*", effect: "allow" },
      ],
    },
  }

  it("evaluates predicates and reports reasons", () => {
    expect(Profile.evaluate({ flag: "full_codemode" }, context)).toEqual({
      included: true,
      reason: 'flag "full_codemode" is enabled',
    })
    expect(Profile.evaluate({ flag: "other" }, context)).toEqual({
      included: false,
      reason: 'flag "other" is disabled',
    })
    expect(Profile.evaluate({ tool: "execute" }, context).included).toBe(true)
    expect(Profile.evaluate({ tool: "shell" }, context)).toEqual({
      included: false,
      reason: 'tool "shell" is unavailable',
    })
    expect(Profile.evaluate({ model: { family: "CLAUDE", id: "claude-sonnet-4" } }, context).included).toBe(true)
    const wrongModel = Profile.evaluate({ model: { provider: "openai", id: "gpt-5" } }, context)
    expect(wrongModel.included).toBe(false)
    expect(wrongModel.reason).toContain("provider")
    expect(wrongModel.reason).toContain("id")
    expect(Profile.evaluate({ env: { local: true, git: false, platform: process.platform } }, context).included).toBe(
      true,
    )
    expect(Profile.evaluate({ env: { git: true } }, context).included).toBe(false)
    expect(Profile.evaluate({ env: { cwd: "/project" } }, context).included).toBe(true)
    expect(Profile.evaluate({ agent: { id: "build", hasSystem: false } }, context).included).toBe(true)
    expect(Profile.evaluate({ agent: { permission: { action: "edit" } } }, context).included).toBe(false)
    expect(Profile.evaluate({ agent: { permission: { action: "edit", effect: "deny" } } }, context).included).toBe(
      true,
    )
    expect(Profile.evaluate({ agent: { permission: { action: "question" } } }, context).included).toBe(true)
  })

  it("evaluates all/any/not", () => {
    expect(Profile.evaluate({ all: [] }, context)).toEqual({ included: true, reason: "all: empty" })
    expect(Profile.evaluate({ any: [] }, context)).toEqual({ included: false, reason: "any: empty" })
    const all = Profile.evaluate(
      { all: [{ flag: "full_codemode" }, { tool: "execute" }, { tool: "shell" }] },
      context,
    )
    expect(all.included).toBe(false)
    expect(all.reason).toContain('all:')
    expect(all.reason).toContain('tool "shell" is unavailable')
    expect(
      Profile.evaluate(
        { any: [{ flag: "other" }, { all: [{ tool: "execute" }, { not: { env: { git: true } } }] }] },
        context,
      ).included,
    ).toBe(true)
    const negated = Profile.evaluate({ not: { flag: "full_codemode" } }, context)
    expect(negated.included).toBe(false)
    expect(negated.reason).toContain('not: flag "full_codemode" is enabled')
  })

  it("treats missing model/env/agent as excluded with a reason", () => {
    expect(Profile.evaluate({ model: { id: "x" } }).included).toBe(false)
    expect(Profile.evaluate({ model: { id: "x" } }).reason).toBe("model is unavailable")
    expect(Profile.evaluate({ env: { local: true } }).reason).toBe("environment is unavailable")
    expect(Profile.evaluate({ agent: { id: "x" } }).reason).toBe("agent is unavailable")
  })
})

describe("Profile renderer", () => {
  const profile: Profile.Resolved = {
    id: "demo",
    name: "Demo",
    blocks: [
      {
        id: "intro",
        name: "Intro",
        type: "prompt",
        prompt: "Hello ${who}; ${missing}; ${hidden}; ${inactive}",
        children: [
          { id: "who", name: "who", type: "prompt", prompt: "world" },
          { id: "hidden", name: "hidden", type: "prompt", prompt: "secret", enabled: false },
          {
            id: "inactive",
            name: "inactive",
            type: "prompt",
            prompt: "never",
            condition: { flag: "off" },
          },
        ],
      },
      {
        id: "append",
        name: "Append",
        type: "prompt",
        prompt: "first",
        children: [
          { id: "a", name: "a", type: "prompt", prompt: "appended", mode: "append" },
          {
            id: "skipped-a",
            name: "skipped-a",
            type: "prompt",
            prompt: "skipped",
            mode: "append",
            condition: { tool: "missing-tool" },
          },
        ],
      },
      {
        id: "after",
        name: "After first line",
        type: "prompt",
        prompt: "Title\nBody",
        children: [{ id: "after-child", name: "after-child", type: "prompt", prompt: "Inserted", mode: "after-first-line" }],
      },
      {
        id: "replace",
        name: "Replace",
        type: "prompt",
        prompt: "parent text",
        children: [{ id: "replace-child", name: "replace-child", type: "prompt", prompt: "replacement", mode: "replace" }],
      },
      {
        id: "choice",
        name: "Choice",
        type: "alternatives",
        branches: [
          { condition: { flag: "full_codemode" }, prompt: "code mode text" },
          { prompt: "direct text" },
        ],
      },
      {
        id: "empty-choice",
        name: "Empty choice",
        type: "alternatives",
        branches: [{ condition: { flag: "never" }, prompt: "never" }],
      },
      { id: "disabled-top", name: "Disabled top", type: "prompt", prompt: "gone", enabled: false },
    ],
  }

  const context: Profile.RenderContext = {
    flags: new Set(["full_codemode"]),
    tools: new Set(["execute"]),
  }

  it("renders blocks in order, substitutes names, applies modes and skips inactive children", () => {
    const result = Profile.render(profile, context)
    expect(result.blocks.map((block) => block.key)).toEqual([
      "profile/demo/intro",
      "profile/demo/append",
      "profile/demo/after",
      "profile/demo/replace",
      "profile/demo/choice",
      "profile/demo/empty-choice",
      "profile/demo/disabled-top",
    ])
    const byId = new Map(result.blocks.map((block) => [block.id, block]))
    expect(byId.get("intro")?.text).toBe("Hello world; ; ; ")
    expect(byId.get("intro")?.included).toBe(true)
    expect(byId.get("append")?.text).toBe("first\n\nappended")
    expect(byId.get("after")?.text).toBe("Title\n\nInserted\n\nBody")
    expect(byId.get("replace")?.text).toBe("replacement")
    expect(byId.get("choice")?.text).toBe("code mode text")
    expect(byId.get("empty-choice")).toMatchObject({ included: false, text: "", reason: "no matching branch" })
    expect(byId.get("disabled-top")).toMatchObject({ included: false, text: "", reason: "disabled" })

    // Unknown and inactive placeholders become empty and produce diagnostics.
    expect(result.diagnostics.map((item) => item.code)).toEqual(
      expect.arrayContaining(["unknown-placeholder", "inactive-placeholder", "no-alternative-branch"]),
    )
    const unknown = result.diagnostics.find((item) => item.code === "unknown-placeholder")!
    expect(unknown.message).toContain("${missing}")
    expect(unknown.blockId).toBe("intro")

    const statuses = new Map(result.statuses.map((item) => [item.blockId, item]))
    expect(statuses.get("hidden")).toMatchObject({ included: false, reason: "disabled" })
    expect(statuses.get("inactive")).toMatchObject({ included: false, reason: 'flag "off" is disabled' })
    expect(statuses.get("skipped-a")?.included).toBe(false)
    expect(statuses.get("intro")?.included).toBe(true)
  })

  it("only interpolates substitute children, accepts arbitrary placeholder names and diagnoses unknown ones", () => {
    const edge: Profile.Resolved = {
      id: "demo",
      name: "Demo",
      blocks: [
        {
          id: "modes",
          name: "Modes",
          type: "prompt",
          prompt: "Parent ${appended} ${replaced} ${after}",
          children: [
            { id: "a", name: "appended", type: "prompt", prompt: "Extra", mode: "append" },
            { id: "r", name: "replaced", type: "prompt", prompt: "Replacement", mode: "replace" },
            { id: "af", name: "after", type: "prompt", prompt: "After", mode: "after-first-line" },
          ],
        },
        {
          id: "names",
          name: "Names",
          type: "prompt",
          prompt: "Hi ${имя ребёнка} and ${unknown name} ${неизвестно}",
          children: [{ id: "child", name: "имя ребёнка", type: "prompt", prompt: "Мир" }],
        },
        {
          id: "empty-replace",
          name: "Empty replace",
          type: "prompt",
          prompt: "keep me",
          children: [{ id: "empty", name: "empty", type: "prompt", prompt: "", mode: "replace" }],
        },
        {
          id: "choice",
          name: "Choice",
          type: "alternatives",
          children: [{ id: "sub", name: "sub", type: "prompt", prompt: "world" }],
          branches: [{ prompt: "Hello ${sub} and ${missing}" }],
        },
      ],
    }
    const result = Profile.render(edge)
    const byId = new Map(result.blocks.map((block) => [block.id, block]))
    expect(byId.get("modes")?.text).toBe("Replacement\n\nAfter")
    expect(byId.get("names")?.text).toBe("Hi Мир and  ")
    expect(byId.get("empty-replace")?.text).toBe("keep me")
    expect(byId.get("choice")?.text).toBe("Hello world and ")
    const nonSubstitute = result.diagnostics.filter((item) => item.code === "non-substitute-placeholder")
    expect(nonSubstitute.map((item) => item.message).join(" ")).toContain("${appended}")
    expect(nonSubstitute.map((item) => item.message).join(" ")).toContain("${replaced}")
    expect(nonSubstitute.map((item) => item.message).join(" ")).toContain("${after}")
    const unknown = result.diagnostics.filter((item) => item.code === "unknown-placeholder")
    expect(unknown.map((item) => item.message).join(" ")).toContain("${unknown name}")
    expect(unknown.map((item) => item.message).join(" ")).toContain("${неизвестно}")
    expect(unknown.map((item) => item.message).join(" ")).toContain("${missing}")
  })

  it("uses the fallback alternatives branch when no condition matches", () => {
    const result = Profile.render(profile, { flags: new Set(), tools: new Set() })
    const choice = result.blocks.find((block) => block.id === "choice")
    expect(choice?.text).toBe("direct text")
    const intro = result.blocks.find((block) => block.id === "intro")!
    // Inactive child placeholder no longer gets flagged as inactive? It still is inactive, so it does.
    expect(intro.text).toBe("Hello world; ; ; ")
    const append = result.blocks.find((block) => block.id === "append")!
    expect(append.text).toBe("first\n\nappended")
  })

  itFs.effect("exposes rendered blocks as stable instruction sources visible to instruction diffing and usage", () =>
    Effect.gen(function* () {
      const result = Profile.render(profile, context)
      const list = Profile.sources(profile, result)
      const observed = yield* Instructions.read(list)
      const emptySource = observed.find((item) => item.key === "profile/demo/disabled-top")!
      expect(emptySource.value).toBe(Instructions.removed)
      const admission = yield* Instructions.diff(observed)
      const values = Object.fromEntries(
        Object.entries(admission.delta).flatMap(([key, hash]) =>
          hash !== "removed" && Object.hasOwn(admission.blobs, hash) ? [[key, admission.blobs[hash]!] as const] : [],
        ),
      )
      const rendered = Instructions.renderInitial(list, values)
      expect(rendered.map((item) => String(item.key))).toEqual([
        "profile/demo/intro",
        "profile/demo/append",
        "profile/demo/after",
        "profile/demo/replace",
        "profile/demo/choice",
      ])
      expect(rendered[0]?.text).toBe("Hello world; ; ; ")
      expect(bucketForSource("profile/demo/intro")).toBe("baseline")
    }),
  )

  itFs.effect("emits a removed update and clears state when profile blocks disappear", () =>
    Effect.gen(function* () {
      const initial = Profile.instructions(profile, context)
      const initialObserved = yield* Instructions.read(initial)
      const admission = yield* Instructions.diff(initialObserved)
      const values = Instructions.applyHashDelta({}, admission.delta)
      const appendKey = "profile/demo/append"
      const appendHash = values[appendKey]!
      const previous = { [appendKey]: admission.blobs[appendHash]! }

      const reduced: Profile.Resolved = {
        ...profile,
        blocks: profile.blocks.filter((block) => block.id === "intro"),
      }
      const nextSources = Profile.instructions(reduced, context)
      const present = new Set(nextSources.map((source) => String(source.key)))
      const stale = Object.keys(values).filter((key) => key.startsWith("profile/") && !present.has(key))
      expect(stale).toContain(appendKey)
      const combined = Instructions.combine([nextSources, Profile.removedSources(stale)])
      const observed = yield* Instructions.read(combined)
      const next = yield* Instructions.diff(observed, values)
      expect(next.delta[appendKey]).toBe("removed")
      expect(next.delta["profile/demo/intro"]).toBeUndefined()
      for (const key of stale) expect(next.delta[key]).toBe("removed")
      const rendered = Instructions.renderUpdate(combined, previous, {
        [appendKey]: Option.none(),
      })
      expect(rendered).toContain("no longer applies")

      const afterRemoval = Instructions.applyHashDelta(values, next.delta)
      expect(afterRemoval[appendKey]).toBeUndefined()
      const readdedObserved = yield* Instructions.read(Profile.instructions(profile, context))
      const readded = yield* Instructions.diff(readdedObserved, afterRemoval)
      expect(readded.delta[appendKey]).toBeDefined()
      expect(readded.delta[appendKey]).not.toBe("removed")
    }),
  )
})

describe("Default profile", () => {
  const model = SessionRunnerModel.resolved(
    languageModel({
      id: "gpt-5.5",
      provider: "test",
      api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1" }),
    }),
    {
      capabilities: { tools: true, input: ["text"], output: ["text"] },
      cost: [],
      limit: { context: 200_000, output: 32_000 },
    },
  )
  const tools = {
    definitions: ["edit", "read", "shell"].map(
      (name) =>
        new ToolDefinition({
          name,
          description: name,
          inputSchema: { type: "object", properties: {} },
        }),
    ),
    execute: () => Effect.die("unused tool execution"),
  }
  const build = Agent.ID.make("build")
  const agent = {
    ...Agent.Info.default(build),
    permissions: [...Agent.Info.default(build).permissions],
  }
  const initial = [{ key: Instructions.Key.make("core/agent"), text: "Agent instructions" }]

  it("is a read-only built-in profile and matches the current base system prompt and keys", () => {
    expect(Profile.defaultProfile).toMatchObject({ id: "default", builtIn: true })
    const toolsNames = tools.definitions.map((tool) => tool.name)
    const system = Profile.Default.system({ agent, tools: toolsNames })
    expect(system).toEqual({ key: "core/system", text: SessionSystemPrompt.make(toolsNames) })
    const transcript = SessionModelRequest.baseTranscript({
      agent,
      model,
      tools,
      initial,
      messages: [],
    })
    expect(transcript.system[0]?.text).toBe(system.text)
    expect(transcript.system[1]?.text).toBe("Agent instructions")
    expect(transcript.system[1]?.metadata).toEqual({ experimental: { instructions: initial } })
  })

  it("keeps agent/<id> system prompts and core/agent instruction keys compatible", () => {
    const exploreID = Agent.ID.make("explore")
    const explore = {
      ...agent,
      id: exploreID,
      system: "Explore prompt",
    }
    expect(Profile.Default.system({ agent: explore, tools: ["read"] })).toEqual({
      key: "agent/explore",
      text: "Explore prompt",
    })
    const transcript = SessionModelRequest.baseTranscript({
      agent: explore,
      model,
      tools,
      initial,
      messages: [],
    })
    expect(transcript.system[0]?.text).toBe("Explore prompt")
    const sources = AgentInstructions.make({ ...agent, instructions: "Review carefully" })
    expect(sources.map((source) => String(source.key))).toEqual(["core/agent"])
  })
})

describe("Profile plugin", () => {
  itPlugin.live("registers a profile as an agent with its metadata and permissions, and reloads changes", () =>
    Effect.gen(function* () {
      const tmp = yield* tmpdirScoped("profiles-plugin-")
      const configDir = path.join(tmp.path, "config")
      const manifest = profilePath(path.join(configDir, "profiles"), "greeter")
      yield* writeFile(
        manifest,
        JSON.stringify({
          version: 1,
          name: "Greeter",
          description: "Says hello",
          mode: "primary",
          color: "#123456",
          permissions: [
            { action: "edit", resource: "*", effect: "deny" },
            { action: "edit", resource: "~/profile/**", effect: "deny" },
          ],
          blocks: [{ id: "hello", name: "Hello", type: "prompt", prompt: "Say hello" }],
        }),
      )
      const agent = yield* Agent.Service
      const profiles = yield* Profile.Service
      const configTest = yield* Config.Test
      const global = Global.Service.of({ ...Global.make(), config: configDir })
      const home = global.home
      const globalConfig = Option.getOrThrow(
        Config.parseInline(
          JSON.stringify({
            permissions: [{ action: "read", resource: "~/global/**", effect: "deny" }],
          }),
        ),
      )
      yield* configTest.setEntries([
        globalConfig,
        new Directory({ type: "directory", path: AbsolutePath.make(configDir) }),
      ])
      yield* ProfilePlugin.Plugin.effect(host({ agent: agentHost(agent), event: { subscribe: () => Stream.empty } })).pipe(
        Effect.provideService(Global.Service, global),
      )

      const id = Agent.ID.make("greeter")
      const info = yield* agent.get(id)
      expect(String(info?.name)).toBe("Greeter")
      expect(info?.description).toBe("Says hello")
      expect(info?.mode).toBe("primary")
      expect(info?.color).toBe("#123456")
      expect(info?.permissions).toContainEqual({
        action: "read",
        resource: path.join(home, "global", "**"),
        effect: "deny",
      })
      expect(info?.permissions).toContainEqual({
        action: "edit",
        resource: path.join(home, "profile", "**"),
        effect: "deny",
      })
      expect(Permission.evaluate("read", path.join(home, "global", "secret.txt"), info?.permissions ?? []).effect).toBe(
        "deny",
      )
      expect(Permission.evaluate("edit", path.join(home, "profile", "notes.md"), info?.permissions ?? []).effect).toBe(
        "deny",
      )
      expect(Permission.evaluate("edit", "src/index.ts", info?.permissions ?? []).effect).toBe("deny")
      expect((yield* profiles.get("greeter"))?.name).toBe("Greeter")
      expect((yield* profiles.get("default"))?.builtIn).toBe(true)

      yield* writeFile(
        manifest,
        JSON.stringify({
          version: 1,
          name: "Greeter",
          description: "Updated description",
          mode: "primary",
          color: "#123456",
          permissions: [{ action: "edit", resource: "*", effect: "deny" }],
          blocks: [{ id: "hello", name: "Hello", type: "prompt", prompt: "Say hello again" }],
        }),
      )
      yield* configTest.emitChange({ path: manifest, type: "update" })
      for (let attempt = 0; attempt < 200; attempt++) {
        if ((yield* agent.get(id))?.description === "Updated description") {
          expect((yield* profiles.get("greeter"))?.blocks[0]?.prompt).toBe("Say hello again")
          return
        }
        yield* Effect.sleep("20 millis")
      }
      return yield* Effect.die(new Error("Timed out waiting for profile reload"))
    }),
  )

  itPlugin.live("removes a profile agent and profile when its file is deleted", () =>
    Effect.gen(function* () {
      const tmp = yield* tmpdirScoped("profiles-delete-")
      const configDir = path.join(tmp.path, "config")
      const manifest = profilePath(path.join(configDir, "profiles"), "temporary")
      yield* writeFile(
        manifest,
        JSON.stringify({
          version: 1,
          name: "Temporary",
          blocks: [{ id: "hello", name: "Hello", type: "prompt", prompt: "Bye soon" }],
        }),
      )
      const agent = yield* Agent.Service
      const profiles = yield* Profile.Service
      const configTest = yield* Config.Test
      yield* configTest.setEntries([new Directory({ type: "directory", path: AbsolutePath.make(configDir) })])
      const global = Global.Service.of({ ...Global.make(), config: configDir })
      yield* ProfilePlugin.Plugin.effect(host({ agent: agentHost(agent), event: { subscribe: () => Stream.empty } })).pipe(
        Effect.provideService(Global.Service, global),
      )

      const id = Agent.ID.make("temporary")
      expect(yield* agent.get(id)).toBeDefined()
      expect((yield* profiles.get("temporary"))?.name).toBe("Temporary")

      yield* Effect.promise(() => fs.rm(path.dirname(manifest), { recursive: true, force: true }))
      yield* configTest.emitChange({ path: manifest, type: "delete" })
      for (let attempt = 0; attempt < 200; attempt++) {
        if ((yield* profiles.get("temporary")) === undefined && (yield* agent.get(id)) === undefined) return
        yield* Effect.sleep("20 millis")
      }
      return yield* Effect.die(new Error("Timed out waiting for profile deletion reload"))
    }),
  )
})
