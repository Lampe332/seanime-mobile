import { describe, expect, it } from "vitest"

import { createHostClient, hostAnswer } from "./client"
import type { HostNativeModule } from "./types"

describe("hostAnswer", () => {
    it("takes an archive with its kind (anime/manga) as an answer, not as a failure", () => {
        expect(hostAnswer('{"pkg":"test.ext.one","kind":"anime"}')).toEqual({ ok: true, json: '{"pkg":"test.ext.one","kind":"anime"}', filePath: null })
        expect(hostAnswer('{"pkg":"test.ext.one","kind":"manga","message":"x"}').ok).toBe(true)
    })

    it("reads a failure with its kind; an unknown kind and no JSON are the host's", () => {
        expect(hostAnswer('{"kind":"incompatible","message":"eu.kanade.Missing"}')).toEqual({ ok: false, kind: "incompatible", message: "eu.kanade.Missing" })
        expect(hostAnswer('{"kind":"strange","message":"m"}')).toEqual({ ok: false, kind: "host", message: "m" })
        expect(hostAnswer("not json")).toMatchObject({ ok: false, kind: "host" })
    })
})

describe("createHostClient", () => {
    const native = {
        load: async () => '{"pkg":"test.ext.one","kind":"anime","sources":[]}',
        inspect: async () => '{"pkg":"test.ext.one","kind":"manga"}',
        install: async () => '{"kind":"untrusted","message":"other key"}',
        call: async (_callId: string, _sourceId: string, method: string) =>
            method === "crash" ? { kind: "crashed", message: "process died" } : method === "other" ? { kind: "restarted", message: "timeout 7" } : { json: '{"kind":"anime"}', filePath: null },
        cancel: async () => {},
        unload: async () => {},
        removeCopy: async () => 2,
    } as unknown as HostNativeModule
    const client = createHostClient(native)

    it("keeps answers that carry a kind of their own", async () => {
        expect(await client.load("/a.apk", "test.ext.one#anime", "f")).toMatchObject({ ok: true })
        expect(await client.inspect("/a.apk")).toEqual({ ok: true, json: '{"pkg":"test.ext.one","kind":"manga"}', filePath: null })
        expect(await client.call("1", "5", "search", "{}", 0)).toEqual({ ok: true, json: '{"kind":"anime"}', filePath: null })
    })

    it("turns the module's failures into their kind", async () => {
        expect(await client.install("/a.apk", "test.ext.one", "f")).toEqual({ ok: false, kind: "untrusted", message: "other key" })
        expect(await client.call("2", "5", "crash", "{}", 0)).toEqual({ ok: false, kind: "crashed", message: "process died" })
        expect(await client.call("3", "5", "other", "{}", 0)).toEqual({ ok: false, kind: "restarted", message: "timeout 7" })
        expect(await client.removeCopy("test.ext.one")).toBe(2)
    })
})
