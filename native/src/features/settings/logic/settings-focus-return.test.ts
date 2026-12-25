import { keepsFocusOnSubmit, returnFocusOnClose } from "@/features/settings/logic/settings-focus"
import { describe, expect, it } from "vitest"

describe("returnFocusOnClose (C-F9)", () => {
    it("closes, then focuses the row that opened the sheet", () => {
        const steps: string[] = []
        const row = { focus: () => steps.push("focus") }
        returnFocusOnClose(false, open => steps.push(open ? "open" : "close"), { current: row })
        expect(steps).toEqual(["close", "focus"])
    })

    it("leaves the focus alone when the sheet opens", () => {
        const steps: string[] = []
        returnFocusOnClose(true, open => steps.push(String(open)), { current: { focus: () => steps.push("focus") } })
        expect(steps).toEqual(["true"])
    })

    it("closes without a row (unmounted)", () => {
        const opened: boolean[] = []
        returnFocusOnClose(false, open => opened.push(open), { current: null })
        expect(opened).toEqual([false])
    })
})

describe("keepsFocusOnSubmit (C-F9)", () => {
    it("keeps the focus with a hardware keyboard, blurs with the on-screen one", () => {
        expect(keepsFocusOnSubmit(false)).toBe(true)
        expect(keepsFocusOnSubmit(true)).toBe(false)
    })
})
