import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { asset, ownRelease, parseReleases, Release, RELEASE_SIGNER, sameVersion, selectCorrection, selectUpdate } from "./app-release-policy"

const release = (v: string, draft = false, prerelease = false): Release => ({
    tag: `v${v}`, body: "- App fixes",
    assets: [asset(`Seanime-Mobile-${v}.apk`, `https://github.com/Lampe332/seanime-mobile/releases/download/v${v}/Seanime-Mobile-${v}.apk`)],
    draft, prerelease,
})

// AppReleasePolicyTest.kt, 1:1
describe("AppReleasePolicy", () => {
    it("newer own APK is offered", () => {
        expect(selectUpdate("1.8.2", [release("1.8.3")])?.version).toBe("1.8.3")
    })
    it("selected asset retains expected bytes and digest for archive validation", () => {
        const r = release("2.0.0")
        const a = { ...r.assets[0], size: 67154647, digest: "sha256:expected" }
        expect(selectUpdate("1.8.8", [{ ...r, assets: [a] }])?.asset).toEqual(a)
    })
    it("release cannot borrow an APK from another version", () => {
        expect(selectUpdate("1.8.8", [{ ...release("2.0.0"), assets: release("1.8.9").assets }])).toBeNull()
    })
    it("same and older are not offered", () => {
        expect(selectUpdate("1.8.2", [release("1.8.2"), release("1.8.1")])).toBeNull()
    })
    it("compares numerically and does not compare backend version", () => {
        expect(selectUpdate("1.9.0", [release("1.10.0")])?.version).toBe("1.10.0")
    })
    it("drafts and prereleases are skipped", () => {
        expect(selectUpdate("1.8.2", [release("2.0.0", true), release("2.1.0", false, true)])).toBeNull()
    })
    it("newest eligible release wins regardless of order", () => {
        expect(selectUpdate("1.8.2", [release("1.8.3"), release("2.0.0")])?.version).toBe("2.0.0")
    })
    it("releases without own APK are skipped", () => {
        expect(selectUpdate("1.8.2", [{ ...release("2.0.0"), assets: [] }])).toBeNull()
    })
    it("desktop and other APK names are rejected", () => {
        expect(selectUpdate("1.8.2", [{
            ...release("2.0.0"),
            assets: [asset("seanime-desktop.apk", "https://github.com/Lampe332/seanime-mobile/releases/download/v2.0.0/seanime-desktop.apk")],
        }])).toBeNull()
    })
    it("foreign repository and insecure urls are rejected", () => {
        const r = release("2.0.0")
        for (const url of [r.assets[0].url.replace("Lampe332", "someone"), r.assets[0].url.replace("https:", "http:"), r.assets[0].url + "?other=1"]) {
            expect(selectUpdate("1.8.2", [{ ...r, assets: [{ ...r.assets[0], url }] }])).toBeNull()
        }
    })
    it("malformed and non-stable versions are rejected", () => {
        for (const v of ["garbage", "1.8.3-beta", "999999999999999.0.0"]) expect(selectUpdate("1.8.2", [release(v)])).toBeNull()
        expect(selectUpdate("unknown", [release("2.0.0")])).toBeNull()
    })
})

describe("GitHub release list", () => {
    it("reads tag, body, flags and assets", () => {
        const [r] = parseReleases([{
            tag_name: "v3.0.0", body: "notes", draft: false, prerelease: false,
            assets: [{ name: "Seanime-Mobile-3.0.0.apk", browser_download_url: "https://x/y.apk", size: 5, digest: "sha256:ab" }],
        }])
        expect(r).toEqual({ tag: "v3.0.0", body: "notes", draft: false, prerelease: false, assets: [asset("Seanime-Mobile-3.0.0.apk", "https://x/y.apk", 5, "sha256:ab")] })
    })
    it("treats missing flags as draft and prerelease (never offered)", () => {
        const [r] = parseReleases([{ tag_name: "v9.0.0" }])
        expect(r.draft && r.prerelease).toBe(true)
    })
    it("rejects an answer that is no list", () => {
        expect(() => parseReleases({ message: "API rate limit exceeded" })).toThrow()
    })
})

describe("a corrected file of the installed version", () => {
    const A = "a".repeat(64)
    const B = "b".repeat(64)
    const none = () => false
    const own = (v: string, digest: string): Release => ({ ...release(v), assets: [{ ...release(v).assets[0], digest }] })

    it("is offered for the same number and another file, with the installed file it replaces", () => {
        const update = selectCorrection(ownRelease("4.6.2", [own("4.6.2", `sha256:${B}`), own("4.6.1", `sha256:${A}`)]), A, none)
        expect(update).toMatchObject({ version: "4.6.2", replaces: A })
        expect(update?.asset.digest).toBe(`sha256:${B}`)
    })
    it("the installed file is no correction, whatever the case of its digest", () => {
        expect(selectCorrection(ownRelease("4.6.2", [own("4.6.2", `sha256:${A.toUpperCase()}`)]), A, none)).toBeNull()
    })
    it("a file this device already had is never offered again", () => {
        expect(selectCorrection(ownRelease("4.6.2", [own("4.6.2", `sha256:${B}`)]), A, sha256 => sha256 === B)).toBeNull()
    })
    it("an installed file that is not known offers nothing", () => {
        const update = ownRelease("4.6.2", [own("4.6.2", `sha256:${B}`)])
        expect(update).not.toBeNull()
        for (const unknown of [undefined, "", "abc"]) expect(selectCorrection(update, unknown, none)).toBeNull()
    })
    it("only the one published release of this number with a digest counts", () => {
        const fine = own("4.6.2", `sha256:${B}`)
        for (const digest of ["", "sha256:", `sha1:${B}`, `sha256:${B}0`]) expect(ownRelease("4.6.2", [own("4.6.2", digest)])).toBeNull()
        expect(ownRelease("4.6.2", [{ ...fine, draft: true }])).toBeNull()
        expect(ownRelease("4.6.2", [{ ...fine, prerelease: true }])).toBeNull()
        expect(ownRelease("4.6.2", [{ ...fine, assets: [] }])).toBeNull()
        expect(ownRelease("4.6.2", [{ ...fine, assets: [{ ...fine.assets[0], url: "https://example.com/Seanime-Mobile-4.6.2.apk" }] }])).toBeNull()
        expect(ownRelease("4.6.2", [fine, fine])).toBeNull()
        expect(ownRelease("4.6.2", [own("4.6.3", `sha256:${B}`), own("4.6.1", `sha256:${B}`)])).toBeNull()
        expect(ownRelease("0.0.0", [fine])).toBeNull()
    })
    it("two texts that are no version are not the same version", () => {
        expect(sameVersion("v4.6.2", "4.6.2")).toBe(true)
        expect(sameVersion("4.6.2-test", "4.6.2-test")).toBe(false)
        expect(sameVersion(undefined, "4.6.2")).toBe(false)
    })
    it("looks for the certificate the build script demands", () => {
        const script = readFileSync(new URL("../../../scripts/build-android.ps1", import.meta.url), "utf8")
        expect(/\$releaseCertSha256 = '([0-9a-f]{64})'/.exec(script)?.[1]).toBe(RELEASE_SIGNER)
    })
})
