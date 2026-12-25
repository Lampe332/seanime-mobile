// geschrieben nach: Nicks Vorgabe für den Bereich Legal (Impressum und Links der Website seanimemobile.com)

import type { Translate } from "@/lib/language/app-language"

/** Settings › About › Legal: who runs the app, how to reach him, and the website's privacy policy and imprint. */
export const LEGAL = {
    name: "Nick Schäfer",
    email: "info@seanimemobile.com",
    website: "https://seanimemobile.com",
    privacy: "https://seanimemobile.com/privacy",
    imprint: "https://seanimemobile.com/imprint",
} as const

/** Settings › About › Community: the app's Discord server (the same invite as on the website and in the README) */
export const DISCORD_INVITE = "https://discord.gg/dxJdj5Dqt9"

/** Settings › About and the foot of More: the Ko-fi page (the same link as in the README and on the website) */
export const KOFI_URL = "https://ko-fi.com/lampe332"

/** Where the app's maker lives, in the app's language */
export function legalRegion(t: Translate) {
    return t("Kanton Basel-Landschaft, Switzerland", "Kanton Basel-Landschaft, Schweiz")
}

/** The imprint in one line, as on the website: name · region · e-mail */
export function imprintLine(t: Translate) {
    return [LEGAL.name, legalRegion(t), LEGAL.email].join(" · ")
}

/** The link the Contact row hands to the mail app */
export function contactHref() {
    return `mailto:${LEGAL.email}`
}

/** The website without its scheme, as the row shows it */
export function shortLink(url: string) {
    return url.replace(/^https?:\/\//, "")
}
