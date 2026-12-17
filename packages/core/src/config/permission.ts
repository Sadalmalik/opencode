export * as ConfigPermission from "./permission.js"

import path from "path"
import { Permission } from "../permission.js"

/**
 * Expands `~` and `$HOME` in permissions whose resources tools resolve as filesystem paths. Bash resources are raw
 * shell text: rewriting `$HOME/private/**` would miss `$HOME/private/key`, and safe expansion needs shell-aware parsing.
 */
export function expandPermissions(rules: Permission.Ruleset, home: string): Permission.Ruleset {
  return rules.map((rule) => (isPathAction(rule.action) ? { ...rule, resource: expandHome(rule.resource, home) } : rule))
}

function isPathAction(action: string): boolean {
  return (Permission.pathActions as readonly string[]).includes(action)
}

export function expandHome(resource: string, home: string) {
  if (resource === "~" || resource === "$HOME") return home
  const relative = resource.startsWith("~/")
    ? resource.slice(2)
    : resource.startsWith("$HOME/") || resource.startsWith("$HOME\\")
      ? resource.slice(6)
      : undefined
  if (relative !== undefined) return (path.posix.isAbsolute(home) ? path.posix : path.win32).join(home, relative)
  return resource
}
