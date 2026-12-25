import { createHmac } from "node:crypto"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createServerPasswordHMACAuth } from "./hmac-auth"

beforeEach(() => { vi.useFakeTimers({ now: 1_700_000_000_900 }) })
afterEach(() => { vi.useRealTimers() })

const expected = (endpoint: string, secret: string) => {
    const claims = Buffer.from(`{"endpoint":"${endpoint}","iat":1700000000,"exp":1700086400}`).toString("base64url")
    return `${claims}.${createHmac("sha256", secret).update(claims).digest("base64url")}`
}

it("signs endpoint and times with the password", async () => {
    expect(await createServerPasswordHMACAuth("pässwort").generateToken("/api/v1/image-proxy")).toBe(expected("/api/v1/image-proxy", "pässwort"))
    expect(await createServerPasswordHMACAuth("").generateToken("/a")).toBe(expected("/a", "seanime-default-secret"))
})

it("makes a query part", async () => {
    const auth = createServerPasswordHMACAuth("x")
    expect(await auth.generateQueryParam("/a")).toBe(`?token=${expected("/a", "x")}`)
    expect(await auth.generateQueryParam("/a", "&")).toBe(`&token=${expected("/a", "x")}`)
})
