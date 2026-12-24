import { createHash } from "node:crypto"
import { beforeEach, describe, expect, it, vi } from "vitest"

/*
 * A corrected file of the installed version, played through with the real updater: GitHub's answer, the phone's files,
 * the installer and the restart of the process are the only stand-ins (test/ has no Android). `phone` survives a
 * restart like the real one.
 */
const phone = vi.hoisted(() => ({
    version: "4.6.2", code: "40602", updated: 1_000, readTime: () => {},
    maps: "", files: new Map<string, Uint8Array>(), served: new Map<string, Uint8Array>(),
    hashedOwn: 0, opened: 0, installer: async () => {},
}))
const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex")
const BASE = "/data/app/~~Zm9v-_1==/com.seanime.app.local-YmFy-_2==/base.apk"

vi.mock("react-native", () => ({ Platform: { OS: "android" } }))
vi.mock("expo-application", () => ({
    get nativeApplicationVersion() { return phone.version },
    get nativeBuildVersion() { return phone.code },
    applicationId: "com.seanime.app.local",
    getLastUpdateTimeAsync: async () => {
        phone.readTime()
        return new Date(phone.updated)
    },
}))
vi.mock("expo-intent-launcher", () => ({
    startActivityAsync: () => {
        phone.opened++
        return phone.installer()
    },
}))
vi.mock("./app-release-policy", async original => ({
    ...await original<typeof import("./app-release-policy")>(),
    RELEASE_SIGNER: createHash("sha256").update("release certificate").digest("hex"),
}))
vi.mock("expo-file-system", () => {
    class Directory {
        uri: string
        constructor(...parts: (string | { uri: string })[]) { this.uri = parts.map(it => typeof it === "string" ? it : it.uri).join("/") }
        get exists() { return [...phone.files.keys()].some(it => it.startsWith(`${this.uri}/`)) }
        create() {}
        delete() { for (const uri of [...phone.files.keys()]) if (uri.startsWith(`${this.uri}/`)) phone.files.delete(uri) }
    }
    class File extends Directory {
        get bytes() {
            const bytes = phone.files.get(this.uri)
            if (!bytes) throw new Error("no such file")
            return bytes
        }
        get exists() { return phone.files.has(this.uri) }
        get size() { return this.bytes.length }
        get contentUri() { return this.uri.replace("file:", "content:") }
        delete() { phone.files.delete(this.uri) }
        async text() {
            if (this.uri !== "file:///proc/self/maps" || !phone.maps) throw new Error("not readable")
            return phone.maps
        }
        async digest() {
            if (this.uri === `file://${BASE}`) phone.hashedOwn++
            return hash(this.bytes)
        }
        open(mode: string) {
            if (mode !== "r") throw new Error("the installed APK is not writable")
            const bytes = this.bytes
            return {
                offset: 0, size: bytes.length, close() {},
                readBytesSync(length: number) { return bytes.slice(this.offset, this.offset += length) },
            }
        }
        static createDownloadTask(url: string, file: File) {
            return {
                downloadAsync: async () => {
                    const bytes = phone.served.get(url)
                    if (!bytes) throw new Error("Network request failed")
                    phone.files.set(file.uri, bytes)
                },
            }
        }
    }
    return { File, Directory, FileMode: { ReadOnly: "r" }, Paths: { document: "file:///files" } }
})

/** An APK as far as the updater reads it: content, APK Signing Block (v2 and v3) with the certificate, central directory */
function apk(content: string, certificate = "release certificate"): Uint8Array {
    const u32 = (n: number) => {
        const bytes = Buffer.alloc(4)
        bytes.writeUInt32LE(n)
        return bytes
    }
    const sized = (...parts: Uint8Array[]) => Buffer.concat([u32(Buffer.concat(parts).length), ...parts])
    const signers = sized(sized(sized(sized(sized(Buffer.from("digest"))), sized(sized(Buffer.from(certificate))), sized()), sized(), sized()))
    const pair = (id: number, value: Uint8Array) => Buffer.concat([u32(value.length + 4), u32(0), u32(id), value])
    const pairs = Buffer.concat([pair(0x42726577, Buffer.alloc(70)), pair(0x7109871a, signers), pair(0xf05368c0, signers)])
    const size = Buffer.concat([u32(pairs.length + 24), u32(0)])
    const front = Buffer.concat([Buffer.from(content), size, pairs, size, Buffer.from("APK Sig Block 42")])
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt32LE(front.length, 16)
    return new Uint8Array(Buffer.concat([front, Buffer.from("central directory"), end]))
}

const A = apk("the first file")
const B = apk("the corrected file")
const C = apk("the file after that")
const mapsOf = (...paths: string[]) => [
    "7a1000-7a2000 r--p 00000000 fd:05 11 /system/framework/framework.jar",
    "7a2000-7a3000 r--s 00001000 fd:05 12 /data/app/~~d2Vi==/com.google.android.webview-dmlldw==/base.apk",
    ...paths.flatMap(path => [`7b1000-7b2000 r--s 05d00000 fd:05 13                         ${path}`, `7b2000-7b9000 r-xp 01000000 fd:05 13                         ${path}`]),
    "7ffd000-7ffe000 rw-p 00000000 00:00 0                                  [stack]", "",
].join("\n")

const asset = (version: string, file: Uint8Array, over: object = {}) => ({
    name: `Seanime-Mobile-${version}.apk`, size: file.length, digest: `sha256:${hash(file)}`,
    browser_download_url: `https://github.com/Lampe332/seanime-mobile/releases/download/v${version}/Seanime-Mobile-${version}.apk`, ...over,
})
const release = (version: string, file: Uint8Array, over: object = {}, assetOver: object = {}) =>
    ({ tag_name: `v${version}`, body: "- Notes", draft: false, prerelease: false, assets: [asset(version, file, assetOver)], ...over })

const TX_KEY = "seanime-mobile-app-update"
const KEYS = [TX_KEY, "seanime-mobile-app-update-known", "seanime-mobile-app-update-files"]
let fetches = 0
/** What GitHub answers from now on */
function github(...releases: ReturnType<typeof release>[]) {
    vi.stubGlobal("fetch", async () => {
        fetches++
        return { ok: true, json: async () => releases }
    })
}
/** The release's file is exchanged (or this is the first one) */
function publish(file: Uint8Array, version = "4.6.2") {
    github(release(version, file))
    phone.served.set(asset(version, file).browser_download_url, file)
}

type Updater = typeof import("./app-updater")
let app: Updater
let storage: typeof import("@/lib/storage")["storage"]

/** A new process with what the old one had stored; the app root reconciles at its start (app-services.tsx) */
async function restart(stored: Record<string, unknown> = {}) {
    const kept = KEYS.map(key => [key, storage?.getString(key)] as const)
    vi.resetModules()
    storage = (await import("@/lib/storage")).storage
    for (const [key, value] of kept) if (value) storage.set(key, value)
    for (const [key, value] of Object.entries(stored)) storage.set(key, JSON.stringify(value))
    app = await import("./app-updater")
    const atLoad = app.readAppDownload().status
    await app.reconcileAppUpdate()
    return atLoad
}
const install = (file: Uint8Array, version = phone.version, code = phone.code) => {
    phone.files.set(`file://${BASE}`, file)
    Object.assign(phone, { version, code, updated: phone.updated + 1_000 })
}
/** Android replaces the package while the installer is open and ends the process */
const installAndEnd = (file: Uint8Array) => {
    phone.installer = () => {
        install(file)
        return new Promise(() => {})
    }
}
const offered = async () => (await app.checkAppUpdate()).release
/** Taps "Download and update" and returns once the installer opened */
async function update() {
    const before = phone.opened
    void app.downloadAppUpdate()
    await vi.waitFor(() => expect(phone.opened).toBe(before + 1))
}

beforeEach(async () => {
    vi.useRealTimers()
    Object.assign(phone, {
        version: "4.6.2", code: "40602", updated: 1_000, readTime: () => {}, maps: mapsOf(BASE),
        files: new Map([[`file://${BASE}`, A]]), served: new Map(), hashedOwn: 0, opened: 0, installer: async () => {},
    })
    for (const key of KEYS) storage?.remove(key)
    fetches = 0
    await restart()
})

describe("what is offered", () => {
    it("the installed file: nothing, and it is read only once per installation", async () => {
        publish(A)
        expect(await offered()).toBeUndefined()
        await restart()
        expect(await offered()).toBeUndefined()
        expect(phone.hashedOwn).toBe(1)
    })

    it("another file for the same number: the correction without notes, from the one request", async () => {
        publish(B)
        expect(await offered()).toMatchObject({ version: "4.6.2", body: "", correction: hash(B) })
        expect(fetches).toBe(1)
        // the stored answer never offers it without asking GitHub and the installed file again
        expect(app.knownAppUpdate()).toBeUndefined()
    })

    it("a higher version always wins, with its notes, and the installed file is not even read", async () => {
        github(release("4.6.3", C), release("4.6.2", B))
        const update = await offered()
        expect(update).toEqual({
            version: "4.6.3", tag_name: "v4.6.3", name: "Seanime Mobile 4.6.3", body: "- Notes", released: true,
            html_url: "https://github.com/Lampe332/seanime-mobile/releases/tag/v4.6.3",
        })
        expect(phone.hashedOwn).toBe(0)
        expect(app.knownAppUpdate()?.release?.version).toBe("4.6.3")
    })

    it.each<[string, () => void]>([
        ["GitHub names no digest", () => github(release("4.6.2", B, {}, { digest: null }))],
        ["the digest is no SHA-256", () => github(release("4.6.2", B, {}, { digest: "sha256:12" }))],
        ["the release is a draft", () => github(release("4.6.2", B, { draft: true }))],
        ["the release is a prerelease", () => github(release("4.6.2", B, { prerelease: true }))],
        ["the file is being exchanged and is missing", () => github(release("4.6.2", B, { assets: [] }))],
        ["two releases have this number", () => github(release("4.6.2", B), release("4.6.2", C))],
        ["only older releases are listed", () => github(release("4.6.1", B))],
        ["the package is signed with another key (test, scratch, other source)", () => phone.files.set(`file://${BASE}`, apk("x", "debug certificate"))],
        ["the installed file has no signing block", () => phone.files.set(`file://${BASE}`, new Uint8Array(4_000))],
        ["the installed file cannot be read", () => phone.files.delete(`file://${BASE}`)],
        ["the process' files cannot be read", () => { phone.maps = "" }],
        ["the app's own APK is not among them", () => { phone.maps = mapsOf() }],
        ["the package was replaced under the running process", () => { phone.maps = mapsOf(`${BASE} (deleted)`) }],
        ["the app is installed as split APKs", () => { phone.maps = mapsOf(BASE, BASE.replace("base.apk", "split_config.arm64_v8a.apk")) }],
        ["another package only starts with the same name", () => { phone.maps = mapsOf(BASE.replace("app.local-", "app.local.test-")) }],
        ["the installation's time is not known", () => { phone.readTime = () => { throw new Error("unavailable") } }],
    ])("nothing when %s", async (_name, change) => {
        publish(B)
        change()
        expect(await offered()).toBeUndefined()
        await expect(app.downloadAppUpdate()).rejects.toThrow("No newer app APK is available")
        expect(app.readAppDownload()).toEqual({ status: "idle" })
        expect(phone.opened).toBe(0)
    })
})

describe("no circle", () => {
    it("offered, installed, confirmed once, and then quiet", async () => {
        publish(B)
        expect((await offered())?.correction).toBe(hash(B))
        installAndEnd(B)
        await update()
        // the new process shows nothing until it knows the installed file
        expect(await restart()).toBe("idle")
        expect(app.readAppDownload()).toEqual({ status: "installed", version: "4.6.2" })
        expect([...phone.files.keys()]).toEqual([`file://${BASE}`])
        app.acknowledgeInstalledUpdate()
        await restart()
        expect(app.readAppDownload()).toEqual({ status: "idle" })
        expect(await offered()).toBeUndefined()
    })

    it("no earlier file comes back, also when GitHub's answer is old; a new one does", async () => {
        publish(B)
        installAndEnd(B)
        await update()
        await restart()
        publish(A)
        expect(await offered()).toBeUndefined()
        publish(C)
        expect((await offered())?.correction).toBe(hash(C))
        installAndEnd(C)
        await update()
        await restart()
        for (const file of [A, B, C]) {
            publish(file)
            expect(await offered()).toBeUndefined()
        }
    })

    it("a file that Android took but that is not what is installed afterwards is not offered again", async () => {
        publish(B)
        installAndEnd(A)
        await update()
        await restart()
        expect(app.readAppDownload()).toEqual({ status: "idle" })
        expect(await offered()).toBeUndefined()
    })

    it("a finished download is not installed over another file than the one it was for", async () => {
        publish(B)
        await app.downloadAppUpdate()
        expect(app.readAppDownload()).toMatchObject({ status: "failed", verified: true, correction: hash(B) })
        install(C)
        await app.openDownloadedApk()
        expect(phone.opened).toBe(1)
        expect(app.readAppDownload()).toEqual({ status: "idle" })
    })

    it("installed by hand: the waiting download is over", async () => {
        publish(B)
        await app.downloadAppUpdate()
        install(B)
        await restart()
        expect(app.readAppDownload().status).toBe("installed")
        expect(await offered()).toBeUndefined()
    })
})

describe("the way to the installation is the usual one", () => {
    it("cancelled: stays ready across a restart, and the retry needs no second download", async () => {
        publish(B)
        await app.downloadAppUpdate()
        const failed = { status: "failed", version: "4.6.2", verified: true, correction: hash(B), error: "Installation cancelled. You can retry the verified APK." }
        expect(app.readAppDownload()).toMatchObject(failed)
        expect(await restart()).toBe("idle")
        expect(app.readAppDownload()).toMatchObject(failed)
        phone.served.clear()
        installAndEnd(B)
        void app.openDownloadedApk()
        await vi.waitFor(() => expect(phone.opened).toBe(2))
        await restart()
        expect(app.readAppDownload()).toEqual({ status: "installed", version: "4.6.2" })
    })

    it("the app ended while the installer was open: still open, and cancelled after the usual time", async () => {
        publish(B)
        phone.installer = () => new Promise(() => {})
        await update()
        await restart()
        expect(app.readAppDownload()).toMatchObject({ status: "installing", correction: hash(B) })
        vi.useFakeTimers({ now: Date.now() + 31 * 60 * 1000, toFake: ["Date"] })
        await restart()
        expect(app.readAppDownload()).toMatchObject({ status: "failed", verified: true, correction: hash(B) })
    })

    it("a download that was cut off can be started again", async () => {
        publish(B)
        await restart({ [TX_KEY]: { status: "downloading", version: "4.6.2", fileName: "Seanime-Mobile-4.6.2.apk", digest: `sha256:${hash(B)}`, replaces: hash(A) } })
        expect(app.readAppDownload()).toMatchObject({ status: "error", correction: hash(B) })
        await app.downloadAppUpdate()
        expect(phone.opened).toBe(1)
    })

    it("size and SHA-256 are checked: another file than GitHub's is deleted and never reaches the installer", async () => {
        publish(B)
        phone.served.set(asset("4.6.2", B).browser_download_url, apk("the wrong file!!!!"))
        await expect(app.downloadAppUpdate()).rejects.toThrow("checksum mismatch")
        expect(app.readAppDownload()).toMatchObject({ status: "error", correction: hash(B), verified: false })
        expect([...phone.files.keys()]).toEqual([`file://${BASE}`])
        expect(phone.opened).toBe(0)
    })

    it("exchanged once more after the download: the newest file is loaded, not the finished one opened", async () => {
        publish(B)
        await restart({ [TX_KEY]: { status: "complete", version: "4.6.2", fileName: "Seanime-Mobile-4.6.2.apk", digest: `sha256:${hash(B)}`, sha256: hash(B), replaces: hash(A) } })
        phone.files.set("file:///files/app-update/Seanime-Mobile-4.6.2.apk", B)
        publish(C)
        await app.downloadAppUpdate()
        expect(app.readAppDownload()).toMatchObject({ correction: hash(C), sha256: hash(C) })
    })

    it("a higher version replaces a waiting correction and completes as before", async () => {
        publish(B)
        await app.downloadAppUpdate()
        publish(C, "4.6.3")
        phone.installer = () => {
            install(C, "4.6.3", "40603")
            return new Promise(() => {})
        }
        await update()
        expect(app.readAppDownload()).not.toHaveProperty("correction")
        await restart()
        expect(app.readAppDownload()).toEqual({ status: "installed", version: "4.6.3" })
    })
})

describe("what 4.6.1 left behind", () => {
    const tx = { version: "4.6.2", fileName: "Seanime-Mobile-4.6.2.apk", digest: `sha256:${hash(A)}`, sha256: hash(A), fromCode: 40601, installStarted: 1 }

    it("its installation of 4.6.2 completes, and its known answer is over", async () => {
        const known = { type: "app", current_version: "4.6.1", release: { version: "4.6.2", tag_name: "v4.6.2", name: "", body: "- Notes", html_url: "", released: true } }
        await restart({ [TX_KEY]: { ...tx, status: "installing" }, "seanime-mobile-app-update-known": known })
        expect(app.readAppDownload()).toEqual({ status: "installed", version: "4.6.2" })
        expect(app.knownAppUpdate()).toBeUndefined()
        app.acknowledgeInstalledUpdate()
        publish(A)
        expect(await offered()).toBeUndefined()
    })

    it.each(["complete", "failed", "error", "downloading"])("a transaction left as %s neither shows nor blocks", async status => {
        await restart({ [TX_KEY]: { ...tx, status, fromCode: undefined } })
        expect(app.readAppDownload()).toEqual({ status: "idle" })
        publish(B)
        await app.downloadAppUpdate()
        expect(phone.opened).toBe(1)
        expect(app.readAppDownload()).toMatchObject({ correction: hash(B) })
    })
})
