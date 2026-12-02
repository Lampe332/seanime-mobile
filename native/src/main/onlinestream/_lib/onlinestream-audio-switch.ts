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
