import { describe, expect, it } from "vitest"
import { addonLinkErrorText, addonNames } from "./stremio.hooks"

const t = (en: string) => en

describe("addonLinkErrorText (Q7)", () => {
    it("says what to check for a wrong and an unreachable link", () => {
        expect(addonLinkErrorText("The addon answered with status 404", t)).toBe("There is no add-on at this link. Copy the link from the add-on's page again.")
        expect(addonLinkErrorText("The addon could not be reached", t)).toBe("The add-on could not be reached. Check the link and your connection.")
        expect(addonLinkErrorText(null, t)).toBe("The add-on could not be reached. Check the link and your connection.")
    })

    it("keeps the other errors' own texts", () => {
        expect(addonLinkErrorText("This is not a valid addon link", t)).toBe("This is not a valid add-on link.")
    })
})

describe("addonNames (Q13)", () => {
    it("numbers equal names", () => {
        expect([...addonNames([{ id: "a", name: "Same" }, { id: "b", name: "Other" }, { id: "c", name: "Same" }]).values()]).toEqual(["Same", "Other", "Same (2)"])
    })
})
