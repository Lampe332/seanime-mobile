import { beforeEach, expect, it, vi } from "vitest"

vi.mock("expo-crypto", () => ({ randomUUID: () => "new-id" }))

beforeEach(() => { vi.resetModules() })

it("makes an id once, stores it and tells the subscribers", async () => {
    const { localStore } = await import("@/lib/storage")
    localStore.removeItem("seanime-client-id")
    const { getClientIdentity, subscribeToClientIdentity } = await import("./client-id")
    const heard = vi.fn()
    const end = subscribeToClientIdentity(heard)
    expect(getClientIdentity()).toEqual({ clientId: "new-id", clientIdProof: "" })
    getClientIdentity()
    end()
    expect(heard).toHaveBeenCalledOnce()
    expect(localStore.getItem("seanime-client-id")).toBe("new-id")
})

it("keeps a stored id", async () => {
    const { localStore } = await import("@/lib/storage")
    localStore.setItem("seanime-client-id", " old-id ")
    const { getClientIdentity } = await import("./client-id")
    expect(getClientIdentity().clientId).toBe("old-id")
})
