import { describe, expect, it, vi } from "vitest"
import { failureText, generalFailureText } from "./core-error-text"
import { isSignInFailure, requestErrorText } from "./request-errors"

describe("isSignInFailure", () => {
    it.each([
        [401, undefined, true],
        [401, { error: " UNAUTHENTICATED " }, true],
        [401, "unauthorized", true],
        [401, { error: "token of the source expired" }, false],
        [429, { error: "Too many authentication attempts" }, true],
        [429, { error: "Too many requests" }, false],
        [500, { error: "unauthorized" }, false],
    ])("%s %j: %s", (status, data, expected) => {
        expect(isSignInFailure(status, data)).toBe(expected)
    })
})

describe("requestErrorText", () => {
    it("has general words when the answer has none", () => {
        expect(requestErrorText(undefined)).toBe(generalFailureText())
        expect(requestErrorText({ error: "" })).toBe(generalFailureText())
    })

    it("keeps the mark of a disabled feature and is silent when nothing is kept offline", () => {
        expect(requestErrorText({ error: "feature disabled: x" })).toBe("feature disabled: x")
        expect(requestErrorText({ error: "no cached data for x" })).toBe("")
        expect(requestErrorText({ error: "cache lookup failed" })).toBe("")
    })

    it("reads plain words and AniList's own errors", () => {
        const log = vi.spyOn(console, "log").mockImplementation(() => undefined)
        expect(requestErrorText("manga not found")).toBe(failureText("manga not found"))
        expect(requestErrorText({ error: "manga not found" })).toBe(failureText("manga not found"))
        expect(requestErrorText({ error: JSON.stringify({ graphqlErrors: [{ message: "Not Found." }] }) })).toBe(failureText("Not Found."))
        expect(requestErrorText({ error: "{}" })).toMatch(/^AniList/)
        expect(requestErrorText({ error: "Too many requests" })).toMatch(/^AniList/)
        log.mockRestore()
    })
})
