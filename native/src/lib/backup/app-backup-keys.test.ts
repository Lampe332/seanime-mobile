// geschrieben nach: lib/backup/app-backup-keys.ts; Werte erfunden, keine Anfrage verlässt den Test

import { describe, expect, it } from "vitest"
import { SAME_EVERYWHERE_KEY, SAME_EVERYWHERE_KEYS, isDeviceKey, isSyncDeviceKey, withoutDeviceKeys } from "./app-backup-keys"

describe("the keys a backup may carry", () => {
    it("keeps the user's choices", () => {
        const choices = {
            "seanime-mobile-language": "\"de\"",
            "marketplace-url": "\"https://example.org/marketplace.json\"",
            "sea-video-core-keybindings": "{}",
        }
        expect(withoutDeviceKeys(choices)).toEqual(choices)
    })

    it("lets the 1,000 downloads secret travel with the file backup and the account's sync", () => {
        expect(isDeviceKey("seanime-mobile-milestone-1000")).toBe(false)
        expect(isSyncDeviceKey("seanime-mobile-milestone-1000")).toBe(false)
        expect(withoutDeviceKeys({ "seanime-mobile-milestone-1000": "true" })).toEqual({ "seanime-mobile-milestone-1000": "true" })
    })

    it("lets the secret color of the first snow travel the same way", () => {
        expect(isDeviceKey("seanime-mobile-first-snow")).toBe(false)
        expect(isSyncDeviceKey("seanime-mobile-first-snow")).toBe(false)
        expect(withoutDeviceKeys({ "seanime-mobile-first-snow": "true" })).toEqual({ "seanime-mobile-first-snow": "true" })
    })

    it("leaves out what belongs to the device or the install: updater state, client id, the core's switches", () => {
        const fromFile = {
            "seanime-mobile-language": "\"en\"",
            "seanime-mobile-app-update": JSON.stringify({ status: "complete", version: "9.9.9", fileName: "Seanime-Mobile-9.9.9.apk", sha256: "0".repeat(64) }),
            "seanime-mobile-app-update-known": "\"9.9.9\"",
            "seanime-client-id": "\"someone-else\"",
            "seanime-client-id-proof": "\"proof\"",
            "seanime-core-write-account": "1234567",
            "RELEASES-get-latest-update": "{}",
            "notified-available-app-update": "\"9.9.9\"",
            "seanime-mobile-airing-next-check": "0",
            "seanime-mobile-legacy-preferences-copied": "true",
            "seanime-mobile-anilist-user": "\"someone\"",
        }
        expect(withoutDeviceKeys(fromFile)).toEqual({ "seanime-mobile-language": "\"en\"" })
    })

    it("the app's language travels in the file backup, never in the account's sync", () => {
        expect(isDeviceKey("seanime-mobile-language")).toBe(false)
        expect(isSyncDeviceKey("seanime-mobile-language")).toBe(true)
        expect(isSyncDeviceKey("seanime-client-id")).toBe(true)
        expect(isSyncDeviceKey("marketplace-url")).toBe(false)
    })

    it("screen, network and installed-app settings travel in the file backup, never in the account's sync", () => {
        const keys = ["sea-ui-settings-show-status-bar", "sea-ui-settings-show-navigation-bar", "sea-ui-settings-amoled", "sea-ui-settings-card-size", "sea-ui-settings-navigation-preload-mode", "sea-playback-downloaded-media",
            "sea-playback-external-player-link", "sea-playback-external-player-link-encode-path", "sea-player-anime4k", "sea-player-decoding", "sea-player-video-output"]
        for (const key of keys) {
            expect(isSyncDeviceKey(key)).toBe(true)
            expect(isDeviceKey(key)).toBe(false)
        }
        expect(isSyncDeviceKey("sea-playback-torrentstream")).toBe(false)
        // the accent colour is taste and follows the account; AMOLED black (above) stays with the screen
        expect(isSyncDeviceKey("sea-ui-settings-accent")).toBe(false)
        expect(isSyncDeviceKey("sea-player-seek-forward-seconds")).toBe(false)
    })

    it("the snow and the gift on Home stay with the device: in the file backup, never in the account's sync", () => {
        for (const key of ["sea-ui-settings-winter-snow", "sea-ui-settings-winter-seen", "sea-ui-settings-winter-gift"]) {
            expect(isSyncDeviceKey(key)).toBe(true)
            expect(isDeviceKey(key)).toBe(false)
        }
        expect(isSyncDeviceKey("sea-ui-settings-winter")).toBe(false)
    })

    it("the switch for the same look is synced itself and names only settings that otherwise stay with the device", () => {
        expect(isSyncDeviceKey(SAME_EVERYWHERE_KEY)).toBe(false)
        for (const key of SAME_EVERYWHERE_KEYS) expect([key, isSyncDeviceKey(key), isDeviceKey(key)]).toEqual([key, true, false])
        for (const key of ["sea-player-decoding", "sea-player-video-output", "sea-playback-external-player-link", "sea-ui-settings-winter-gift"]) expect(SAME_EVERYWHERE_KEYS).not.toContain(key)
    })

    it("matches whole names only where the list says so", () => {
        expect(isDeviceKey("seanime-mobile-airing-next")).toBe(true)
        expect(isDeviceKey("seanime-mobile-airing-notifications")).toBe(false)
        expect(isDeviceKey("my-notified-available-app-update")).toBe(false)
    })
})
