import { type ExtensionPrompt, modalAfter, pluginQuery, promptsAfter } from "@/features/plugin/logic/plugin-manager-logic"
import { describe, expect, it } from "vitest"

describe("pluginQuery", () => {
    it("is empty without parameters", () => {
        expect(pluginQuery({})).toBe("")
        expect(pluginQuery({ id: undefined })).toBe("")
    })
    it("joins lists and encodes names and values", () => {
        expect(pluginQuery({ id: "1", none: undefined, "a b": ["x", "y&z"] })).toBe("?id=1&a%20b=x%2Cy%26z")
    })
})

describe("modalAfter", () => {
    it("opens, updates and closes", () => {
        const open = modalAfter(null, { action: "open", title: "One", components: [1] })
        expect(open).toMatchObject({ title: "One", components: [1] })
        expect(modalAfter(open, { action: "update", components: [2] })).toMatchObject({ title: "One", components: [2] })
        expect(modalAfter(open, { action: "close" })).toBeNull()
    })
    it("stays closed on an update", () => {
        expect(modalAfter(null, { action: "update", title: "One" })).toBeNull()
    })
})

describe("promptsAfter", () => {
    const prompt = (id: string, more: Partial<ExtensionPrompt> = {}): ExtensionPrompt => ({ id, kind: "auth", ...more })
    it("queues each prompt once, in the order they came", () => {
        const queue = [prompt("a"), prompt("b"), prompt("a")].reduce<ExtensionPrompt[]>(promptsAfter, [])
        expect(queue.map(({ id }) => id)).toEqual(["a", "b"])
    })
    it("drops expired ones and ignores those without an id", () => {
        const queue = [prompt("a"), prompt("b")]
        expect(promptsAfter(queue, prompt("a", { expired: true }))).toEqual([prompt("b")])
        expect(promptsAfter(queue, prompt(""))).toBe(queue)
        expect(promptsAfter(queue, null)).toBe(queue)
    })
})
