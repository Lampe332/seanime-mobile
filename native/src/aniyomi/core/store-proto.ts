/**
 * Reads a protobuf store index into the object shape of the store JSON. Field numbers after Mihon's
 * NetworkExtensionStore (sources in field 8) and Aniyomi's store (isTorrent in field 8, sources in field 9).
 * Throws on bytes that are not such a message.
 */

type Field = { no: number; wire: number; num: bigint; bytes: Uint8Array }

const NONE = new Uint8Array(0)
const ZERO = BigInt(0)

function fields(data: Uint8Array): Field[] {
    const out: Field[] = []
    let at = 0
    const varint = (): bigint => {
        let value = ZERO
        for (let shift = 0; shift < 70; shift += 7) {
            if (at >= data.length) throw new Error("protobuf: truncated varint")
            const byte = data[at++] ?? 0
            value |= BigInt(byte & 0x7f) << BigInt(shift)
            if (byte < 0x80) return value
        }
        throw new Error("protobuf: varint too long")
    }
    const skip = (size: number) => {
        if (at + size > data.length) throw new Error("protobuf: truncated field")
        at += size
    }
    while (at < data.length) {
        const tag = Number(varint())
        const no = Math.floor(tag / 8)
        const wire = tag % 8
        if (no === 0) throw new Error("protobuf: field number 0")
        if (wire === 0) out.push({ no, wire, num: varint(), bytes: NONE })
        else if (wire === 2) {
            const length = Number(varint())
            const start = at
            skip(length)
            out.push({ no, wire, num: ZERO, bytes: data.subarray(start, at) })
        } else if (wire === 1) skip(8)
        else if (wire === 5) skip(4)
        else throw new Error(`protobuf: wire type ${wire}`)
    }
    return out
}

function bytesOf(f: Field): Uint8Array {
    if (f.wire !== 2) throw new Error(`protobuf: field ${f.no} is not length-delimited`)
    return f.bytes
}

function text(f: Field): string {
    return new TextDecoder().decode(bytesOf(f))
}

function int(f: Field): bigint {
    if (f.wire !== 0) throw new Error(`protobuf: field ${f.no} is not a number`)
    return BigInt.asIntN(64, f.num)
}

function source(data: Uint8Array): Record<string, unknown> {
    const s: Record<string, unknown> = {}
    for (const f of fields(data)) {
        if (f.no === 1) s.id = int(f).toString()
        else if (f.no === 2) s.name = text(f)
        else if (f.no === 3) s.language = text(f)
        else if (f.no === 4) s.homeUrl = text(f)
    }
    return s
}

function extension(data: Uint8Array): Record<string, unknown> {
    const e: Record<string, unknown> = {}
    const sources: Record<string, unknown>[] = []
    for (const f of fields(data)) {
        if (f.no === 1) e.name = text(f)
        else if (f.no === 2) e.packageName = text(f)
        else if (f.no === 3) {
            const resources: Record<string, unknown> = {}
            for (const r of fields(bytesOf(f))) {
                if (r.no === 1) resources.apkUrl = text(r)
                else if (r.no === 2) resources.iconUrl = text(r)
            }
            e.resources = resources
        } else if (f.no === 4) e.extensionLib = text(f)
        else if (f.no === 5) e.versionCode = Number(int(f))
        else if (f.no === 6) e.versionName = text(f)
        else if (f.no === 7) e.contentWarning = Number(int(f))
        else if (f.no === 8 && f.wire === 0) e.isTorrent = f.num !== ZERO
        else if (f.no === 8 || f.no === 9) sources.push(source(bytesOf(f)))
    }
    e.sources = sources
    return e
}

function extensionList(data: Uint8Array): { extensions: Record<string, unknown>[] } {
    return { extensions: fields(data).filter((f) => f.no === 1).map((f) => extension(bytesOf(f))) }
}

/** A store (name, signing key, contact, list or list address) or a bare extension list (`{ extensions }`) */
export function decodeStoreProto(data: Uint8Array): Record<string, unknown> {
    const all = fields(data)
    if (!all.some((f) => [2, 3, 4, 101, 102].includes(f.no))) {
        const list = extensionList(data)
        if (list.extensions.length === 0) throw new Error("protobuf: neither a store nor an extension list")
        return list
    }
    const store: Record<string, unknown> = {}
    for (const f of all) {
        if (f.no === 1) store.name = text(f)
        else if (f.no === 2) store.badgeLabel = text(f)
        else if (f.no === 3) store.signingKey = text(f)
        else if (f.no === 4) {
            const contact: Record<string, unknown> = {}
            for (const c of fields(bytesOf(f))) {
                if (c.no === 1) contact.website = text(c)
                else if (c.no === 2) contact.discord = text(c)
            }
            store.contact = contact
        } else if (f.no === 5) store.iconUrl = text(f)
        else if (f.no === 101) store.extensionList = extensionList(bytesOf(f))
        else if (f.no === 102) store.extensionListUrl = text(f)
    }
    return store
}
