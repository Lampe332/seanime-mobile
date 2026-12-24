/** Only published stable universal APKs from this app's own repository are eligible (AppReleasePolicy.kt). */
export const REPOSITORY = "Lampe332/seanime-mobile"
export const RELEASES_URL = `https://api.github.com/repos/${REPOSITORY}/releases?per_page=30`

export type ReleaseAsset = { name: string, url: string, size: number, digest: string }
export type Release = { tag: string, body: string, assets: ReleaseAsset[], draft: boolean, prerelease: boolean }
/** `replaces`: set for a corrected file of the installed version's own release: the SHA-256 of the installed file */
export type Update = { version: string, release: Release, asset: ReleaseAsset, replaces?: string }

/** SHA-256 of the certificate every released APK is signed with (scripts/build-android.ps1 checks the same one) */
export const RELEASE_SIGNER = "a5da25c722fd776fe92935544801f2661d0690b0afd73d69e4cba58f1f23a7d4"

export const asset = (name: string, url: string, size: number = 0, digest: string = ""): ReleaseAsset => ({ name, url, size, digest })

function version(value: string): number[] | null {
    const clean = value.startsWith("v") ? value.slice(1) : value
    if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(clean)) return null
    const parts = clean.split(".").map(Number)
    // Kotlin's toIntOrNull: beyond Int it is no version
    return parts.every(part => Number.isSafeInteger(part) && part <= 2_147_483_647) ? parts : null
}

export function compareVersions(a: string, b: string): number {
    const left = version(a)
    const right = version(b)
    if (!left || !right) return 0
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1
    return 0
}

/** Both are the same plain x.y.z (compareVersions also says 0 when one of them is no version) */
export function sameVersion(a: string | undefined, b: string): boolean {
    return !!a && !!version(a) && !!version(b) && compareVersions(a, b) === 0
}

/** The hex of GitHub's "sha256:…" in lower case; anything else is no digest */
export function digestHex(digest: string | undefined): string | undefined {
    return /^sha256:([0-9a-f]{64})$/i.exec(digest ?? "")?.[1].toLowerCase()
}

/** A published stable release with this app's own APK, else null */
function offer(release: Release): Update | null {
    if (release.draft || release.prerelease || !version(release.tag)) return null
    const v = release.tag.startsWith("v") ? release.tag.slice(1) : release.tag
    const name = `Seanime-Mobile-${v}.apk`
    const expected = `https://github.com/${REPOSITORY}/releases/download/${release.tag}/${name}`
    const found = release.assets.find(it => it.name === name && it.url === expected && it.url.startsWith("https:"))
    return found ? { version: v, release, asset: found } : null
}

/** The newest release with a higher version number. It always comes before a corrected file (selectCorrection). */
export function selectUpdate(current: string, releases: Release[]): Update | null {
    if (!version(current)) return null
    let best: Update | null = null
    for (const release of releases) {
        const update = offer(release)
        if (!update || compareVersions(update.version, current) <= 0) continue
        if (!best || compareVersions(update.version, best.version) > 0) best = update
    }
    return best
}

/** The release of the installed version, when it is the only one with that number and GitHub names its file's SHA-256 */
export function ownRelease(current: string, releases: Release[]): Update | null {
    const own = releases.map(offer).filter(update => !!update && sameVersion(update.version, current))
    return own.length === 1 && digestHex(own[0]?.asset.digest) ? own[0] : null
}

/**
 * The own release's file as a corrected file: only when the installed file is known for sure and is another one, and
 * never a file this device already `had`, so nothing is offered in a circle.
 */
export function selectCorrection(own: Update | null, installed: string | undefined, had: (sha256: string) => boolean): Update | null {
    const offered = digestHex(own?.asset.digest)
    if (!own || !offered || !installed || !/^[0-9a-f]{64}$/.test(installed)) return null
    return offered === installed || had(offered) ? null : { ...own, replaces: installed }
}

/** GitHub's release list (JSON) → releases; a missing flag counts as draft/prerelease, so it is never offered. */
export function parseReleases(json: unknown): Release[] {
    if (!Array.isArray(json)) throw new Error("GitHub answered without a release list")
    return json.map((release: any) => ({
        tag: String(release?.tag_name ?? ""),
        body: String(release?.body ?? ""),
        draft: release?.draft !== false,
        prerelease: release?.prerelease !== false,
        assets: (Array.isArray(release?.assets) ? release.assets : []).map((it: any) =>
            asset(String(it?.name ?? ""), String(it?.browser_download_url ?? ""), Number(it?.size) || 0, String(it?.digest ?? ""))),
    }))
}
