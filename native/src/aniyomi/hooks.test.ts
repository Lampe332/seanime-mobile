import { QueryClient } from "@tanstack/react-query"
import { describe, expect, it } from "vitest"

import { HOST_ENDPOINTS as E } from "./endpoints"
import { type HostExtensions, checkHostUpdates } from "./hooks"

const answer = (updates: number): HostExtensions => ({
    available: [],
    installed: Array.from({ length: 2 }, (_, i) => ({ pkg: `p.${i}`, hasUpdate: i < updates }) as HostExtensions["installed"][number]),
    failures: [],
})

describe("checkHostUpdates", () => {
    it("reads the repos again exactly once, waits for it, then marks the repo list stale", async () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        let reads = 0
        await qc.fetchQuery({ queryKey: [E.GetHostExtensions.key], queryFn: async () => answer(reads++ === 0 ? 0 : 1) })
        await qc.fetchQuery({ queryKey: [E.GetHostRepos.key], queryFn: async () => [] })
        expect(await checkHostUpdates(qc)).toBe(1)
        expect(reads).toBe(2)
        expect(qc.getQueryState([E.GetHostRepos.key])?.isInvalidated).toBe(true)
    })

    it("fails when the read fails", async () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        let reads = 0
        await qc.fetchQuery({ queryKey: [E.GetHostExtensions.key], queryFn: async () => { if (reads++) throw new Error("down"); return answer(0) } })
        await expect(checkHostUpdates(qc)).rejects.toThrow("down")
    })

    it("answers 0 while the host's list was never read", async () => {
        expect(await checkHostUpdates(new QueryClient())).toBe(0)
    })
})
