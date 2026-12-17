export * as ProfileDiagnostics from "./diagnostics.js"

export type Level = "warning" | "error"

export type Code =
  | "invalid-json"
  | "invalid-profile"
  | "invalid-id"
  | "prompt-source"
  | "prompt-file-path"
  | "prompt-file-missing"
  | "duplicate-block-id"
  | "duplicate-child-name"
  | "duplicate-profile"
  | "unknown-placeholder"
  | "inactive-placeholder"
  | "non-substitute-placeholder"
  | "multiple-replace"
  | "no-alternative-branch"
  | "unsupported-block"

export interface Diagnostic {
  readonly level: Level
  readonly code: Code
  readonly message: string
  readonly path?: string
  readonly blockId?: string
}

export const error = (code: Code, message: string, extra: Omit<Diagnostic, "level" | "code" | "message"> = {}): Diagnostic => ({
  level: "error",
  code,
  message,
  ...extra,
})

export const warning = (
  code: Code,
  message: string,
  extra: Omit<Diagnostic, "level" | "code" | "message"> = {},
): Diagnostic => ({
  level: "warning",
  code,
  message,
  ...extra,
})
