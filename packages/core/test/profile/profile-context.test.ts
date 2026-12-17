import { describe, expect } from "bun:test"
import fs from "fs/promises"
import path from "path"
import { Effect, Layer, Option, Stream } from "effect"
import { Agent } from "@opencode/core/agent"
import { Database } from "@opencode/core/database/database"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { FileMutation } from "@opencode/core/file-mutation"
import { FileWrite } from "@opencode/core/file-write"
import { Flag } from "@opencode/core/flag"
import { Formatter } from "@opencode/core/formatter"
import { InstructionBuiltIns } from "@opencode/core/instructions/builtins"
import { InstructionDiscovery } from "@opencode/core/instruction-discovery"
import { Instructions } from "@opencode/core/instructions/index"
import { Location } from "@opencode/core/location"
import { Mcp } from "@opencode/core/mcp/index"
import { Profile } from "@opencode/core/profile/index"
import { ProfilePlugin } from "@opencode/core/profile/plugin"
import { ReferenceInstructions } from "@opencode/core/reference/instructions"
import { AbsolutePath } from "@opencode/core/schema"
import { Session } from "@opencode/core/session"
import { SessionContext } from "@opencode/core/session/context"
import { InstructionState } from "@opencode/core/session/instruction-state"
import { InstructionBlobTable } from "@opencode/core/session/sql"
import { SkillInstructions } from "@opencode/core/skill/instructions"
import { Global } from "@opencode/util/global"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { tmpdirScoped } from "../fixture/tmpdir"
import { testEffect } from "../lib/effect"
import { readInitial } from "../lib/instructions"
import { PluginTestLayer } from "../plugin/fixture"
import { agentHost, host } from "../plugin/host"

const emptyInstructions = () => Effect.succeed(Instructions.empty)
const layer = Layer.mergeAll(
  PluginTestLayer,
  AppNodeBuilder.build(
    LayerNode.group([SessionContext.node, Profile.node, FileMutation.node, FileWrite.node, Formatter.node]),
    [
      Location.node.replace(Location.boundNode({ directory: AbsolutePath.make("/project") })),
      Mcp.node.replace(
        Layer.mock(Mcp.Service, {
          awaitStartup: () => Effect.void,
          instructions: () => Effect.succeed([]),
          tools: () => Effect.succeed([]),
        }),
      ),
      InstructionBuiltIns.node.replace(Layer.mock(InstructionBuiltIns.Service, { load: emptyInstructions })),
      InstructionDiscovery.node.replace(
        Layer.mock(InstructionDiscovery.Service, {
          project: true,
          global: true,
          claude: true,
          load: emptyInstructions,
        }),
      ),
      SkillInstructions.node.replace(Layer.mock(SkillInstructions.Service, { load: emptyInstructions })),
      ReferenceInstructions.node.replace(Layer.mock(ReferenceInstructions.Service, { load: emptyInstructions })),
    ],
  ),
).pipe(Layer.provide(Layer.succeed(Flag.Overrides, undefined)))

const it = testEffect(layer)

const writeFile = (filepath: string, content: string) =>
  Effect.promise(async () => {
    await fs.mkdir(path.dirname(filepath), { recursive: true })
    await fs.writeFile(filepath, content, "utf8")
  })

describe("ProfilePlugin and SessionContext", () => {
  it.effect("puts rendered profile blocks into the selected session instructions", () =>
    Effect.gen(function* () {
      const tmp = yield* tmpdirScoped("profiles-context-")
      const configDir = path.join(tmp.path, "config")
      yield* writeFile(
        path.join(configDir, "profiles", "greeter", "profile.jsonc"),
        JSON.stringify({
          version: 1,
          name: "Greeter",
          blocks: [
            {
              id: "hello",
              name: "Hello",
              type: "prompt",
              prompt: "Say hello to ${who}",
              children: [{ id: "who", name: "who", type: "prompt", prompt: "the user" }],
            },
            { id: "off", name: "Off", type: "prompt", prompt: "Hidden", enabled: false },
          ],
        }),
      )
      const agents = yield* Agent.Service
      const global = Global.Service.of({ ...Global.make(), config: configDir })
      yield* ProfilePlugin.Plugin.effect(host({ agent: agentHost(agents), event: { subscribe: () => Stream.empty } })).pipe(
        Effect.provideService(Global.Service, global),
      )

      const sessions = yield* Session.Service
      const context = yield* SessionContext.Service
      const session = yield* sessions.create({
        location: Location.Ref.make({ directory: AbsolutePath.make("/project") }),
        agent: Agent.ID.make("greeter"),
      })
      const selection = yield* context.select(session.id)
      expect(yield* readInitial(selection.instructions)).toMatchObject({
        values: { "profile/greeter/hello": "Say hello to the user" },
      })
      const observed = yield* Instructions.read(selection.instructions)
      expect(observed.find((entry) => String(entry.key) === "profile/greeter/off")?.value).toBe(Instructions.removed)
    }),
  )

  it.effect("emits a removed source for persisted profile blocks after switching profiles", () =>
    Effect.gen(function* () {
      const tmp = yield* tmpdirScoped("profiles-switch-")
      const configDir = path.join(tmp.path, "config")
      const profilesRoot = path.join(configDir, "profiles")
      yield* writeFile(
        path.join(profilesRoot, "greeter", "profile.jsonc"),
        JSON.stringify({
          version: 1,
          name: "Greeter",
          blocks: [{ id: "hello", name: "Hello", type: "prompt", prompt: "Say hello" }],
        }),
      )
      yield* writeFile(
        path.join(profilesRoot, "reviewer", "profile.jsonc"),
        JSON.stringify({
          version: 1,
          name: "Reviewer",
          blocks: [{ id: "review", name: "Review", type: "prompt", prompt: "Review code" }],
        }),
      )
      const agents = yield* Agent.Service
      const global = Global.Service.of({ ...Global.make(), config: configDir })
      yield* ProfilePlugin.Plugin.effect(host({ agent: agentHost(agents), event: { subscribe: () => Stream.empty } })).pipe(
        Effect.provideService(Global.Service, global),
      )

      const sessions = yield* Session.Service
      const context = yield* SessionContext.Service
      const { db } = yield* Database.Service
      const session = yield* sessions.create({
        location: Location.Ref.make({ directory: AbsolutePath.make("/project") }),
        agent: Agent.ID.make("greeter"),
      })
      const greeter = yield* context.select(session.id)
      const greeterObserved = yield* Instructions.read(greeter.instructions)
      const greeterAdmission = yield* Instructions.diff(greeterObserved)
      const previous = Instructions.applyHashDelta({}, greeterAdmission.delta)
      const greeterKey = "profile/greeter/hello"
      const previousHash = previous[greeterKey]!
      const previousBlob = greeterAdmission.blobs[previousHash]!
      yield* db
        .insert(InstructionBlobTable)
        .values(
          Object.values(previous).map((hash) => ({
            hash: Instructions.Hash.make(hash),
            value: greeterAdmission.blobs[hash]!,
          })),
        )
        .run()
        .pipe(Effect.orDie)
      yield* InstructionState.initialize(db, session.id, 1, previous)

      yield* sessions.switchAgent({ sessionID: session.id, agent: Agent.ID.make("reviewer") })
      const reviewer = yield* context.select(session.id)
      const observed = yield* Instructions.read(reviewer.instructions)
      expect(observed.find((entry) => String(entry.key) === "profile/reviewer/review")?.value).toBe("Review code")
      expect(observed.find((entry) => String(entry.key) === greeterKey)?.value).toBe(Instructions.removed)
      const next = yield* Instructions.diff(observed, previous)
      expect(next.delta[greeterKey]).toBe("removed")
      const text = Instructions.renderUpdate(reviewer.instructions, { [greeterKey]: previousBlob }, {
        [greeterKey]: Option.none(),
      })
      expect(text).toContain("no longer applies")

      // The first request after switching still has the old key in initial_values; the tombstone must
      // not render that old text into the baseline while the removed notice is emitted.
      const initial = yield* InstructionState.initial(db, session.id, reviewer.instructions)
      expect(initial.map((item) => String(item.key))).not.toContain(greeterKey)
      expect(Instructions.join(initial)).not.toContain("Say hello")
    }),
  )
})
