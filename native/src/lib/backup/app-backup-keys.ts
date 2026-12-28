// geschrieben nach: lib/backup/app-backup.ts (die Liste der Geräte-Schlüssel stand dort) und docs/SECURITY-AUDIT.md (Befund „Restore schreibt Geräte-Schlüssel“); kein Server-Quelltext

/*
 * Which keys of the app's own store (lib/storage.ts) a backup may carry. Keys that belong to this device or this
 * install stay out in both directions: a backup does not take them along, and a restore does not write them, whatever
 * the file says. The second half matters for a file that was not made by the app: the updater's state (which APK was
 * checked), the client id and the core's own switches are never set from outside.
 */

/** Keys of the store that belong to this device or this install, not to the user's choices */
const DEVICE_KEYS = [
    /^seanime-core-/,
    /^seanime-client-id/,
    /^seanime-mobile-airing-(announced|next|next-check|scheduled)$/,
    /^seanime-mobile-app-update/,
    /^notified-available-app-update$/,
    /^RELEASES-/,
    /^seanime-mobile-legacy-preferences-copied$/,
    /^seanime-mobile-anilist-user$/,
    /^seanime-mobile-language-android(-boot)?$/,
    // the own profile picture: a file in this device's documents folder and when it was chosen (lib/account/profile-picture.ts).
    // Its synced entry ("…-synced", profile-picture-sync.ts) is not named here: it goes into sync packages and backups.
    /^seanime-mobile-profile-picture(-at)?$/,
    // whether this device's user was asked about "update progress automatically" (lib/anilist/auto-progress-question.ts)
    /^seanime-mobile-auto-progress-decided$/,
    // the app lock asks this device's own lock (lib/app-lock): a restore or a sync must not turn it on elsewhere
    /^seanime-mobile-app-lock$/,
]

export function isDeviceKey(key: string): boolean {
    return DEVICE_KEYS.some(pattern => pattern.test(key))
}

/**
 * Keys the account's sync keeps on each device although a file backup carries them: the app's language is chosen per
 * device (a tablet set to German must not switch the phone). So are the status and navigation bar, AMOLED black, the card size and preloading (they depend
 * on the screen and the network), Anime4K upscaling (it depends on the GPU and battery) and the player for files with the
 * external player link (they depend on the installed apps).
 * The file backup is the user's own step and keeps them.
 */
const SYNC_DEVICE_KEYS = [
    /^seanime-mobile-language$/,
    /^sea-ui-settings-show-status-bar$/,
    /^sea-ui-settings-show-navigation-bar$/,
    /^sea-ui-settings-amoled$/,
    /^sea-ui-settings-card-size$/,
    /^sea-ui-settings-navigation-preload-mode$/,
    // the 4.6.0 UI (lib/theme/ui-settings.ts): layout, its parts, glass, color mode and motion depend on the screen and the GPU
    /^sea-ui-settings-(layout|glass|color-mode|motion|entry-banner)$/,
    /^sea-ui-settings-part-[a-z-]+$/,
    // the snow and the gift on Home: each device has its own switch, its own first snow and its own package
    /^sea-ui-settings-winter-(snow|seen|gift)$/,
    /^sea-playback-downloaded-media$/,
    /^sea-player-anime4k$/,
    /^sea-player-decoding$/,
    /^sea-player-video-output$/,
    /^sea-playback-external-player-link$/,
    /^sea-playback-external-player-link-encode-path$/,
]

/** "Everything the same on all devices" (settings → Account → Sync): on, the sync carries SAME_EVERYWHERE_KEYS too. Synced itself. */
export const SAME_EVERYWHERE_KEY = "sea-ui-settings-same-everywhere"

/**
 * The keys of SYNC_DEVICE_KEYS that follow the account while the switch is on: how the app looks and moves. Whole names,
 * so that a setting left at its default (no entry in the store) can be named too. What depends on the hardware or the
 * installed apps stays with the device: the video decoding and output, the players for files, the winter gift's state.
 */
export const SAME_EVERYWHERE_KEYS: readonly string[] = [
    "seanime-mobile-language",
    ...["show-status-bar", "show-navigation-bar", "amoled", "card-size", "navigation-preload-mode", "layout", "glass", "color-mode", "motion", "entry-banner", "winter-snow",
        ...["navigation-bar", "headers", "home-header", "home-rows", "cards", "anime-header", "episode-list", "lists", "discover", "downloads", "more", "player-controls", "accent", "cover-color"].map(part => `part-${part}`),
    ].map(name => `sea-ui-settings-${name}`),
    "sea-player-anime4k",
]

/** isDeviceKey for the account's sync (account-app.ts): what never goes into a sync package and is never taken from one (SAME_EVERYWHERE_KEYS do while the switch is on, core/account/sync.ts) */
export function isSyncDeviceKey(key: string): boolean {
    return isDeviceKey(key) || SYNC_DEVICE_KEYS.some(pattern => pattern.test(key))
}

/** The preferences without the device's own keys: what a backup takes along and what a restore may write */
export function withoutDeviceKeys(preferences: Record<string, string>): Record<string, string> {
    return Object.fromEntries(Object.entries(preferences).filter(([key]) => !isDeviceKey(key)))
}
