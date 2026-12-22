/**
 * Sub/Dub switch of the online page: the list of the other audio is fetched first, and the switch happens only when it
 * has the episode on screen. Otherwise the audio and the running stream stay as they are and the page says why.
 * - `numbers`: the episode numbers of the other audio's list, `null` when that list could not be loaded
 * - `current`: the episode on screen, null when none is chosen yet (then any list will do)
 */
export type AudioSwitchDecision = "switch" | "episode-missing" | "list-failed"

export function audioSwitchDecision(current: number | null, numbers: number[] | null): AudioSwitchDecision {
    if (numbers === null) return "list-failed"
    if (current === null) return "switch"
    return numbers.includes(current) ? "switch" : "episode-missing"
}

/** The toast of a switch that did not happen, in the app's language (`t(english, german)`) */
export function audioSwitchMessage(decision: Exclude<AudioSwitchDecision, "switch">, episode: number | null, toDub: boolean,
    t: (english: string, german: string) => string): string {
    if (decision === "list-failed") {
        return toDub ? t("Dub list could not be loaded", "Die Dub-Liste konnte nicht geladen werden")
            : t("Sub list could not be loaded", "Die Sub-Liste konnte nicht geladen werden")
    }
    return toDub ? t(`Episode ${episode} isn't available dubbed`, `Folge ${episode} gibt es nicht als Dub`)
        : t(`Episode ${episode} isn't available subbed`, `Folge ${episode} gibt es nicht als Sub`)
}

/**
 * The audio a source really delivers for the chosen one: without dub support it is always sub, so the list, the stream and
 * a download never carry the wrong label. A source not loaded yet keeps the wish.
 */
export function sourceAudio(source: { supportsDub?: boolean } | undefined, wish: boolean): { dubbed: boolean, canSwitch: boolean } {
    if (!source) return { dubbed: wish, canSwitch: true }
    return { dubbed: !!source.supportsDub && wish, canSwitch: !!source.supportsDub }
}

/** The toast when another source was picked while an episode plays and that source cannot go on with it */
export function providerSwitchMessage(decision: Exclude<AudioSwitchDecision, "switch">, episode: number | null,
    t: (english: string, german: string) => string): string {
    return decision === "list-failed"
        ? t("That source could not be loaded. The current one keeps playing.", "Diese Quelle konnte nicht geladen werden. Die bisherige läuft weiter.")
        : t(`Episode ${episode} isn't available there. The current source keeps playing.`, `Folge ${episode} gibt es dort nicht. Die bisherige Quelle läuft weiter.`)
}
