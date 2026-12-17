export * as ProfileService from "./service.js"

import { makeLocationNode } from "@opencode/util/effect/app-node"
import { Context, Effect, Layer, Ref } from "effect"
import type { Diagnostic } from "./diagnostics.js"
import { ProfileDefault } from "./default.js"
import type { Resolved } from "./schema.js"

export interface Interface {
  /** Loaded user profiles plus the read-only built-in default profile. */
  readonly list: () => Effect.Effect<ReadonlyArray<Resolved>>
  readonly get: (id: string) => Effect.Effect<Resolved | undefined>
  readonly set: (profiles: ReadonlyArray<Resolved>, diagnostics?: ReadonlyArray<Diagnostic>) => Effect.Effect<void>
  readonly diagnostics: () => Effect.Effect<ReadonlyArray<Diagnostic>>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/Profile") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const state = yield* Ref.make<{
      readonly profiles: ReadonlyArray<Resolved>
      readonly diagnostics: ReadonlyArray<Diagnostic>
    }>({ profiles: [], diagnostics: [] })
    return Service.of({
      list: () => Effect.map(Ref.get(state), (current) => [ProfileDefault.profile, ...current.profiles]),
      get: (id) =>
        Effect.map(Ref.get(state), (current) =>
          id === ProfileDefault.ID ? ProfileDefault.profile : current.profiles.find((profile) => profile.id === id),
        ),
      set: (profiles, diagnostics = []) => Ref.set(state, { profiles, diagnostics }),
      diagnostics: () => Effect.map(Ref.get(state), (current) => current.diagnostics),
    })
  }),
)

export const node = makeLocationNode({ service: Service, layer, deps: [] })
