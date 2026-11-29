// geschrieben nach: Bauplan MAL Teil A (Stück S1, Abschnitte 3 und 5), Muster core/trackers/config.ts; MAL-Angaben aus der öffentlichen API-Doku, bis S6 unbelegt

/* Names, addresses and limits of MyAnimeList. The two secrets stay on this device (never in SYNCED_SECRETS). */

/** JSON `{ access, refresh, expiresAt }` */
export const MAL_SESSION_SECRET = "seanime-core.mal-session"
/** JSON `{ verifier, state, redirectUri, createdAt }`, lives at most 10 minutes */
export const MAL_LOGIN_SECRET = "seanime-core.mal-login"

export const MAL_AUTHORIZE_URL = "https://myanimelist.net/v1/oauth2/authorize"
export const MAL_TOKEN_URL = "https://myanimelist.net/v1/oauth2/token"
export const MAL_API_URL = "https://api.myanimelist.net/v2"

/** The app's redirect per variant (release, test app, scratch app), `<scheme>://auth/mal` */
export const MAL_REDIRECTS = ["seanime://auth/mal", "seanime-native://auth/mal", "seanime-scratch://auth/mal"] as const

/** One timeline for the whole app, reading and writing together (no published limit, plan §5: prüfen) */
export const MAL_GAP_MS = 1100
export const MAL_TIMEOUT_MS = 15_000
/** Waits for 429 longer than this are not sat out: the request counts as failed */
export const MAL_LONGEST_WAIT_MS = 10_000
export const MAL_LOGIN_MAX_AGE_MS = 10 * 60 * 1000
/** A sign-in with less than this left is renewed before it is used */
export const MAL_RENEW_AHEAD_MS = 24 * 60 * 60 * 1000

/** The account of MAL's rows in `anilist_changes` */
export const malAccountOf = (username: string) => `mal:${username}`

/** Read from the build only; never written into the repo. MAL's public client has no secret */
export function malClientId(): string {
    return (process.env.EXPO_PUBLIC_MAL_CLIENT_ID ?? "").trim()
}

export function malAvailable(): boolean {
    return malClientId() !== ""
}
