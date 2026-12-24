import { readStoredJSON, storage } from "@/lib/storage"
import * as Application from "expo-application"
import { CryptoDigestAlgorithm, digest } from "expo-crypto"
import { File, FileMode } from "expo-file-system"
import { RELEASE_SIGNER } from "./app-release-policy"

/*
 * Which file is installed, for a corrected file of the same version (docs/BUILD.md, "Exchange the file of a release").
 * Version and versionCode say nothing then, but Android keeps the installed APK bit for bit, so its SHA-256 is compared
 * with the one GitHub names. Nothing is guessed: no path, more than one APK, a package that is not signed with the
 * release key (test and scratch builds, other sources) or any error means "not known", and then nothing is offered.
 * The file is read once per installation (98 MB, off the JS thread) and only when GitHub's list holds this version.
 *
 * Every file that was installed here is remembered. None of them is ever offered again, which rules out a circle.
 */
export type InstalledFile = { sha256: string, updated: number }

const FILES_KEY = "seanime-mobile-app-update-files"
const REMEMBERED = 50
const MAPS = "file:///proc/self/maps"

type Files = { installation?: string, sha256?: string, had?: string[] }
const readFiles = () => readStoredJSON<Files | null>(FILES_KEY, null) ?? {}

export function hadFile(sha256: string): boolean {
    return !!readFiles().had?.includes(sha256.toLowerCase())
}

export function rememberFile(sha256: string, installation?: string) {
    const { had = [], ...saved } = readFiles()
    storage.set(FILES_KEY, JSON.stringify({
        ...saved, ...(installation ? { installation, sha256 } : undefined),
        had: [...had.filter(it => it !== sha256), sha256].slice(-REMEMBERED),
    }))
}

/** The app's own APK among the files Android mapped into this process; null when it is not exactly one base.apk */
export function ownApkPath(maps: string, applicationId: string): string | null {
    const mapped = new Set([...maps.matchAll(/ (\/\S+\.apk)$/gm)].map(line => line[1]))
    const own = [...mapped].filter(path => {
        const folder = /^(?:\/data|\/mnt\/expand\/[^/]+)\/app\/(?:~~[^/]+\/)?([^/]+)\/[^/]+\.apk$/.exec(path)?.[1]
        return folder?.startsWith(`${applicationId}-`)
    })
    return own.length === 1 && own[0].endsWith("/base.apk") ? own[0] : null
}

const SIGNATURE_V3 = 0xf05368c0
const SIGNATURE_V2 = 0x7109871a
const MAX_BLOCK = 1024 * 1024

/**
 * The certificate of the APK's only signer, from the APK Signing Block before the ZIP's central directory
 * (source.android.com/docs/security/features/apksigning/v2). Android checked the signature itself at the installation.
 */
export function signingCertificate(size: number, read: (offset: number, length: number) => Uint8Array): Uint8Array | null {
    const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const end = view(read(size - 22, 22))
    if (end.getUint32(0, true) !== 0x06054b50) return null
    const directory = end.getUint32(16, true)
    const footer = read(directory - 24, 24)
    if (String.fromCharCode(...footer.subarray(8)) !== "APK Sig Block 42") return null
    const length = view(footer).getUint32(0, true) - 24
    if (length <= 0 || length > MAX_BLOCK) return null
    const block = read(directory - 24 - length, length)
    const data = view(block)
    const found = new Map<number, Uint8Array>()
    for (let at = 0; at + 12 <= length;) {
        const pair = data.getUint32(at, true)
        const id = data.getUint32(at + 8, true)
        if (id === SIGNATURE_V3 || id === SIGNATURE_V2) {
            // signers { signer { signed data { digests, certificates { certificate, … }, … }, … } }, each with its length first
            const signers = at + 12
            if (data.getUint32(signers, true) !== data.getUint32(signers + 4, true) + 4) return null
            const certificates = signers + 16 + data.getUint32(signers + 12, true)
            const start = certificates + 8
            found.set(id, block.slice(start, start + data.getUint32(certificates + 4, true)))
        }
        at += 8 + pair
    }
    return found.get(SIGNATURE_V3) ?? found.get(SIGNATURE_V2) ?? null
}

async function signer(apk: File): Promise<string | null> {
    const handle = apk.open(FileMode.ReadOnly)
    try {
        const certificate = signingCertificate(handle.size ?? 0, (offset, length) => {
            handle.offset = offset
            const bytes = handle.readBytesSync(length)
            if (bytes.length !== length) throw new Error("APK ends early")
            return bytes
        })
        if (!certificate?.length) return null
        const hash = new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, new Uint8Array(certificate)))
        return Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("")
    }
    finally {
        handle.close()
    }
}

const lastUpdate = async () => (await Application.getLastUpdateTimeAsync()).getTime()

async function readInstalledFile(): Promise<InstalledFile | null> {
    const applicationId = Application.applicationId
    const updated = await lastUpdate()
    if (!applicationId || !(updated > 0)) return null
    const installation = [applicationId, Application.nativeApplicationVersion, Application.nativeBuildVersion, updated].join("|")
    const saved = readFiles()
    if (saved.installation === installation && saved.sha256) return { sha256: saved.sha256, updated }
    const path = ownApkPath(await new File(MAPS).text(), applicationId)
    if (!path) return null
    const apk = new File(`file://${path}`)
    if (await signer(apk) !== RELEASE_SIGNER) return null
    const sha256 = (await apk.digest("SHA-256")).toLowerCase()
    if (!/^[0-9a-f]{64}$/.test(sha256) || await lastUpdate() !== updated) return null
    rememberFile(sha256, installation)
    return { sha256, updated }
}

let reading: Promise<InstalledFile | null> | undefined

/** The installed APK, or null when it is not known for sure; calls at the same time share one reading */
export function installedFile(): Promise<InstalledFile | null> {
    reading ??= readInstalledFile().catch(() => null).finally(() => {
        reading = undefined
    })
    return reading
}
