export * as ProfilePlugin from "./plugin.js"

import { define } from "@opencode/plugin/effect/plugin"
import type { Entry } from "@opencode/schema/config"
import path from "path"
import { Effect } from "effect"
import { Agent } from "../agent.js"
import { Config } from "../config.js"
import { ConfigEntryObserver } from "../config/plugin/entry-observer.js"
import { ConfigPermission } from "../config/permission.js"
import { FSUtil } from "@opencode/util/fs-util"
import { Global } from "@opencode/util/global"
import { ProfileLoader } from "./loader.js"
import { Service as ProfileService } from "./service.js"

export const Plugin = define({
  id: "opencode.profile",
  effect: Effect.fn("ProfilePlugin")(function* (ctx) {
    const config = yield* Config.Service
    const fs = yield* FSUtil.Service
    const global = yield* Global.Service
    const profiles = yield* ProfileService
    const root = path.join(global.config, "profiles")
    // Kept alongside loaded profiles so transforms can apply global config permissions and expand paths
    // synchronously; observeSources refreshes it before requesting the agent reload.
    let configEntries: readonly Entry[] = []

    const load = Effect.fnUntraced(function* () {
      const [result, entries] = yield* Effect.all([ProfileLoader.loadWith(fs, [root]), config.entries()])
      configEntries = entries
      yield* profiles.set(result.profiles, result.diagnostics)
      for (const diagnostic of result.diagnostics) {
        yield* Effect.logWarning("profile diagnostic", { ...diagnostic })
      }
      return result.profiles
    })

    const loaded = yield* ConfigEntryObserver.observeSources({
      config,
      event: ctx.event,
      directories: ["profiles"],
      load,
      reload: ctx.agent.reload(),
    })

    const runSync = Effect.runSyncWith(yield* Effect.context())
    yield* ctx.agent.transform((editor) => {
      const globalPermissions = ConfigPermission.expandPermissions(
        configEntries.flatMap((entry) => (entry.type === "document" ? (entry.info.permissions ?? []) : [])),
        global.home,
      )
      for (const profile of loaded.documents) {
        const id = Agent.ID.make(profile.id)
        const exists = editor.get(id) !== undefined
        if (exists) runSync(Effect.logWarning("profile id collides with an existing agent", { id: profile.id }))
        editor.update(id, (agent) => {
          if (!exists) agent.permissions.push(...globalPermissions)
          agent.name = Agent.Name.make(profile.name)
          if (profile.description !== undefined) agent.description = profile.description
          if (profile.mode !== undefined) agent.mode = profile.mode
          if (profile.hidden !== undefined) agent.hidden = profile.hidden
          if (profile.color !== undefined) agent.color = profile.color
          if (profile.permissions !== undefined)
            agent.permissions.push(...ConfigPermission.expandPermissions(profile.permissions, global.home))
        })
      }
    })
  }),
})
