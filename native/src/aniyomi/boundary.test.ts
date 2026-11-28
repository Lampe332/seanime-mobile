import fs from "node:fs"
import path from "node:path"
import ts from "typescript"
import { describe, expect, it } from "vitest"

// The rules that keep the extension host out of a build without it (Aniyomi plan 10.3). Tokens are read with the
// TypeScript scanner, so comments (stripped from the bundle) do not count; string literals, template text, JSX text and
// identifiers do. Test files are not bundled and are skipped.
const SRC = path.resolve(__dirname, "..")
const HOST_DIR = path.resolve(__dirname)
const WORD = /aniyomi/i
const GATE = "@/aniyomi"

function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) return sourceFiles(full)
        return /\.(ts|tsx|js|jsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : []
    })
}

function tokens(file: string): { kind: ts.SyntaxKind; text: string }[] {
    const variant = /\.(tsx|jsx)$/.test(file) ? ts.LanguageVariant.JSX : ts.LanguageVariant.Standard
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, variant, fs.readFileSync(file, "utf8"))
    const out: { kind: ts.SyntaxKind; text: string }[] = []
    for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
        out.push({ kind, text: scanner.getTokenText() })
    }
    return out
}

function specifiers(file: string): string[] {
    const text = fs.readFileSync(file, "utf8")
    const found: string[] = []
    for (const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)["'`]([^"'`]+)["'`]/gm)) found.push(m[1])
    return found
}

function intoHostDir(file: string, spec: string): boolean {
    if (spec === GATE) return false
    if (spec.startsWith(GATE + "/")) return true
    if (!spec.startsWith(".")) return false
    const target = path.resolve(path.dirname(file), spec)
    return target === HOST_DIR || target.startsWith(HOST_DIR + path.sep)
}

function exportNames(file: string): string[] {
    const text = fs.readFileSync(file, "utf8")
    const names = new Set<string>()
    for (const m of text.matchAll(/^export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm)) {
        names.add(m[1])
    }
    for (const m of text.matchAll(/^export\s+(?:type\s+)?\{([^}]*)\}/gm)) {
        for (const part of m[1].split(",")) {
            const name = part.trim().split(/\s+as\s+/).pop()?.replace(/^type\s+/, "")
            if (name) names.add(name)
        }
    }
    if (/^export\s+default\b/m.test(text)) names.add("default")
    return [...names].sort()
}

const outside = sourceFiles(SRC).filter((file) => !file.startsWith(HOST_DIR + path.sep))

describe("extension host boundary", () => {
    it("is imported from outside its folder only through @/aniyomi", () => {
        expect(outside.length).toBeGreaterThan(100)
        expect(tokens(path.join(HOST_DIR, "index.ts")).some((token) => token.text === '"CoreAniyomi"')).toBe(true)
        const offenders = outside.flatMap((file) =>
            specifiers(file)
                .filter((spec) => intoHostDir(file, spec))
                .map((spec) => `${path.relative(SRC, file)}: ${spec}`),
        )
        expect(offenders).toEqual([])
    })

    it("has no name or text with the word outside its folder", () => {
        const offenders = outside.flatMap((file) =>
            tokens(file)
                .filter((token) => WORD.test(token.text) && !(token.kind === ts.SyntaxKind.StringLiteral && token.text.slice(1, -1) === GATE))
                .map((token) => `${path.relative(SRC, file)}: ${token.text}`),
        )
        expect(offenders).toEqual([])
    })

    it("has no route file with the word in its name", () => {
        const routes = path.join(SRC, "app")
        const walk = (dir: string): string[] =>
            fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
                const full = path.join(dir, entry.name)
                return [...(WORD.test(entry.name) ? [path.relative(SRC, full)] : []), ...(entry.isDirectory() ? walk(full) : [])]
            })
        expect(walk(routes)).toEqual([])
    })

    it("gives index.ts and absent.ts the same neutral export names", () => {
        const gate = exportNames(path.join(HOST_DIR, "index.ts"))
        expect(gate.length).toBeGreaterThan(0)
        expect(exportNames(path.join(HOST_DIR, "absent.ts"))).toEqual(gate)
        expect(gate.filter((name) => WORD.test(name))).toEqual([])
    })

    it("keeps absent.ts free of imports from the folder", () => {
        const file = path.join(HOST_DIR, "absent.ts")
        const own = specifiers(file).filter((spec) => spec === GATE || spec.startsWith(GATE + "/") || spec.startsWith("."))
        expect(own).toEqual([])
        expect(tokens(file).filter((token) => WORD.test(token.text))).toEqual([])
    })
})
