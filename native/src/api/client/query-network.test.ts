import { onlineManager, QueryClient, QueryObserver } from "@tanstack/react-query"
import { afterEach, describe, expect, it, vi } from "vitest"
import { isOnline, refetchFailedOnReconnect } from "./query-network"

const settle = () => new Promise(resolve => setTimeout(resolve, 20))

describe("isOnline", () => {
    it("is offline without a connection or on a network without internet, unknown counts as online", () => {
        expect(isOnline({ isConnected: false, isInternetReachable: false })).toBe(false)
        expect(isOnline({ isConnected: true, isInternetReachable: false })).toBe(false)
        expect(isOnline({ isConnected: true, isInternetReachable: null })).toBe(true)
        expect(isOnline({ isConnected: null, isInternetReachable: null })).toBe(true)
        expect(isOnline({ isConnected: true, isInternetReachable: true })).toBe(true)
    })
})

describe("a query client that never waits for the network", () => {
    const client = new QueryClient({
        defaultOptions: { queries: { networkMode: "always", refetchOnReconnect: refetchFailedOnReconnect, retry: false, staleTime: Infinity } },
    })
    client.mount()
    const stops: (() => void)[] = []
    const watch = (key: string, queryFn: () => Promise<string>) => {
        const observer = new QueryObserver(client, { queryKey: [key], queryFn })
        stops.push(observer.subscribe(() => undefined))
        return observer
    }

    afterEach(() => {
        stops.splice(0).forEach(stop => stop())
        client.clear()
        onlineManager.setOnline(true)
    })

    it("asks offline too, the core answers from the device", async () => {
        onlineManager.setOnline(false)
        const read = vi.fn(async () => "stored")
        const observer = watch("stored", read)
        await settle()
        expect(read).toHaveBeenCalledTimes(1)
        expect(observer.getCurrentResult().data).toBe("stored")
    })

    it("asks a failed read once more when the network is back, and leaves loaded and unwatched ones alone", async () => {
        onlineManager.setOnline(false)
        const failing = vi.fn(async () => {
            if (!onlineManager.isOnline()) throw new Error("Network Error")
            return "loaded"
        })
        const loaded = vi.fn(async () => "stored")
        const left = vi.fn(async () => { throw new Error("Network Error") })
        const observer = watch("failing", failing)
        watch("loaded", loaded)
        const stopLeft = new QueryObserver(client, { queryKey: ["left"], queryFn: left }).subscribe(() => undefined)
        await settle()
        stopLeft()
        expect(observer.getCurrentResult().isError).toBe(true)
        onlineManager.setOnline(true)
        await settle()
        expect(observer.getCurrentResult().data).toBe("loaded")
        expect(failing).toHaveBeenCalledTimes(2)
        expect(loaded).toHaveBeenCalledTimes(1)
        expect(left).toHaveBeenCalledTimes(1)
    })
})
