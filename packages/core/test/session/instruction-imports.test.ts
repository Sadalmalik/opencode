import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { SessionInstructionImports } from "@opencode/core/session/instruction-imports"

const host = (files: Record<string, string>) => ({
  resolve: (target: string, fromPath: string) =>
    Effect.sync(() => {
      if (target.startsWith("/")) return target
      const base = fromPath.slice(0, fromPath.lastIndexOf("/") + 1)
      return `${base}${target}`
    }),
  read: (filepath: string) =>
    Effect.sync(() => {
      if (filepath.includes("unavailable")) return { type: "unavailable" as const }
      const content = files[filepath]
      return content === undefined ? { type: "missing" as const } : { type: "file" as const, content }
    }),
})

describe("SessionInstructionImports", () => {
  test("parses @path lines outside fenced code blocks", () => {
    const parsed = SessionInstructionImports.parseImports(
      ["# Rules", "@rules/a.md", "```", "@ignored.md", "```", '  @"rules with space.md"  ', "@"].join("\n"),
    )
    expect(parsed).toEqual([
      { line: 1, target: "rules/a.md" },
      { line: 5, target: "rules with space.md" },
    ])
  })

  test("replaces imports recursively and collects imported paths", async () => {
    const files = {
      "/project/CLAUDE.md": "# Main\n@rules/a.md\n$end",
      "/project/rules/a.md": "A\n@nested/b.md",
      "/project/rules/nested/b.md": "B",
    }
    const result = await Effect.runPromise(
      SessionInstructionImports.expand({
        path: "/project/CLAUDE.md",
        content: files["/project/CLAUDE.md"],
        host: host(files),
      }),
    )
    expect(result).toEqual({
      type: "expanded",
      content: "# Main\nA\nB\n$end",
      imports: ["/project/rules/a.md", "/project/rules/nested/b.md"],
    })
  })

  test("resolves relative and absolute paths", async () => {
    const files = {
      "/project/CLAUDE.md": "@sub/relative.md\n@/absolute/file.md",
      "/project/sub/relative.md": "REL",
      "/absolute/file.md": "ABS",
    }
    const result = await Effect.runPromise(
      SessionInstructionImports.expand({
        path: "/project/CLAUDE.md",
        content: files["/project/CLAUDE.md"],
        host: host(files),
      }),
    )
    expect(result).toEqual({
      type: "expanded",
      content: "REL\nABS",
      imports: ["/project/sub/relative.md", "/absolute/file.md"],
    })
  })

  test("stops at the maximum recursion depth", async () => {
    const files: Record<string, string> = { "/p/main.md": "@d1.md" }
    for (let level = 1; level <= 5; level++) files[`/p/d${level}.md`] = `@d${level + 1}.md`
    files["/p/d6.md"] = "TOO DEEP"
    const result = await Effect.runPromise(
      SessionInstructionImports.expand({ path: "/p/main.md", content: files["/p/main.md"], host: host(files) }),
    )
    expect(result).toEqual({
      type: "expanded",
      content: "@d6.md",
      imports: ["/p/d1.md", "/p/d2.md", "/p/d3.md", "/p/d4.md", "/p/d5.md"],
    })
  })

  test("leaves missing, cyclic and over-depth imports literal", async () => {
    const files = {
      "/p/main.md": "@missing.md\n@a.md",
      "/p/a.md": "@b.md",
      "/p/b.md": "@a.md",
    }
    const result = await Effect.runPromise(
      SessionInstructionImports.expand({ path: "/p/main.md", content: files["/p/main.md"], host: host(files) }),
    )
    expect(result).toEqual({
      type: "expanded",
      content: "@missing.md\n@a.md",
      imports: ["/p/a.md", "/p/b.md"],
    })

    const over = await Effect.runPromise(
      SessionInstructionImports.expand({
        path: "/p/main.md",
        content: files["/p/main.md"],
        host: host(files),
        depth: SessionInstructionImports.MAX_DEPTH,
      }),
    )
    expect(over).toEqual({ type: "expanded", content: "@missing.md\n@a.md", imports: [] })
  })

  test("propagates unavailable reads", async () => {
    const files = { "/p/main.md": "@unavailable.md" }
    const result = await Effect.runPromise(
      SessionInstructionImports.expand({ path: "/p/main.md", content: files["/p/main.md"], host: host(files) }),
    )
    expect(result).toEqual({ type: "unavailable" })
  })
})
