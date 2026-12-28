import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { noteWithout } from "./same-everywhere"

const ONLY_HERE = "Only on this device."

describe("noteWithout", () => {
    it("takes the sentence out wherever it stands", () => {
        expect(noteWithout("Clock at the top. Only on this device.", ONLY_HERE)).toBe("Clock at the top.")
        expect(noteWithout("Only on this device. Loading ahead costs requests.", ONLY_HERE)).toBe("Loading ahead costs requests.")
        expect(noteWithout(ONLY_HERE, ONLY_HERE)).toBeUndefined()
        expect(noteWithout("Synced.", ONLY_HERE)).toBe("Synced.")
    })

    it("finds it in every language: a note says it in the words of the sentence on its own", () => {
        const folder = path.join(__dirname, "../i18n")
        for (const file of fs.readdirSync(folder).filter(name => name.endsWith(".json"))) {
            const texts = JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")) as Record<string, string>
            for (const [english, text] of Object.entries(texts)) if (english.includes(ONLY_HERE)) expect([file, english, text.includes(texts[ONLY_HERE]!)]).toEqual([file, english, true])
        }
    })
})
