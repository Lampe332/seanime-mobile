import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, expect, it, vi } from "vitest"

// the app's files folder is a real temporary folder; the functions of expo-file-system/legacy work on it through Node
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "extensions-"))

vi.mock("expo-file-system/legacy", () => ({
    documentDirectory: `${dir}/`,
    getInfoAsync: async (uri: string) => {
        if (!fs.existsSync(uri)) return { exists: false, isDirectory: false }
        const stat = fs.statSync(uri)
        return { exists: true, isDirectory: stat.isDirectory(), size: stat.size, modificationTime: stat.mtimeMs / 1000 }
    },
    makeDirectoryAsync: async (uri: string) => void fs.mkdirSync(uri, { recursive: true }),
    readDirectoryAsync: async (uri: string) => fs.readdirSync(uri),
    readAsStringAsync: async (uri: string) => fs.readFileSync(uri, "utf8"),
    writeAsStringAsync: async (uri: string, text: string) => fs.writeFileSync(uri, text),
    moveAsync: async ({ from, to }: { from: string; to: string }) => fs.renameSync(from, to),
    deleteAsync: async (uri: string) => fs.rmSync(uri, { force: true }),
}))
vi.mock("@/api/client/core-move", () => ({}))
vi.mock("@/api/client/core-sandbox", () => ({ extensionTools: () => ({}) }))
vi.mock("@/lib/helpers/debug", () => ({ logger: () => ({ info: () => undefined }) }))

const { extensionPlaceFor } = await import("./core-extensions")

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

it("removes what a killed write left, once per run and nothing else", async () => {
    const put = (...parts: string[]) => {
        const file = path.join(dir, ...parts)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, "x")
    }
    put("extensions", "one.json")
    put("extensions", "two.json.part")
    put("cache", "extension-settings.cache")
    put("cache", "extension-settings.cache.part")
    put("cache", "other.cache")

    const place = extensionPlaceFor({ pause: async () => undefined, waiting: (wait: unknown) => wait } as unknown as Parameters<typeof extensionPlaceFor>[0])
    expect(await place.folder.names()).toEqual(["one.json"])
    expect(fs.readdirSync(path.join(dir, "extensions"))).toEqual(["one.json"])
    expect(fs.readdirSync(path.join(dir, "cache")).sort()).toEqual(["extension-settings.cache", "other.cache"])

    // a write running later keeps its part
    put("extensions", "three.json.part")
    await place.folder.write("four.json", "{}")
    expect(fs.readdirSync(path.join(dir, "extensions")).sort()).toEqual(["four.json", "one.json", "three.json.part"])
})
