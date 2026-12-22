import type { Extension_Extension } from "@/api/generated/types"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { plural, type Translate } from "@/lib/app-language"
import React from "react"
import type { CheckTone, CheckView } from "../_lib/source-check"
import { type SourceCheck, useSourceCheck } from "../_lib/use-source-check"

/*
 * The words of the source check (docs: Seanime_Source_Checker_Plan.md §4): one sentence per state, read out to a screen
 * reader when the check ends. The test title comes from AniList at run time.
 */

export const SOURCE_CHECK_TONE_CLASS: Record<CheckTone, string> = {
    accent: "text-sm-accent",
    warning: "text-sm-warning",
    danger: "text-sm-danger",
    muted: "text-sm-text-muted",
}

/** The sentence for a check's state; null before the first check */
export function sourceCheckLine(view: CheckView, type: string | undefined, t: Translate): string | null {
    const answer = view.answer
    const title = answer?.found || answer?.query || ""
    const manga = type === "manga-provider"
    switch (view.state) {
        case "idle":
            return null
        case "checking":
            return t("Checking…", "Wird geprüft …")
        case "works": {
            const n = answer?.count
            if (!title) return t("Works.", "Funktioniert.")
            if (type === "anime-torrent-provider" && n !== undefined) {
                const results = plural(t, n, ["1 result", "{0} results"], ["1 Treffer", "{0} Treffer"])
                return t(`Works. ${results} for ${title}`, `Funktioniert. ${results} für ${title}`)
            }
            if (n === undefined) return t(`Works. Found: ${title}`, `Funktioniert. Gefunden: ${title}`)
            const items = manga
                ? plural(t, n, ["1 chapter", "{0} chapters"], ["1 Kapitel", "{0} Kapitel"])
                : plural(t, n, ["1 episode", "{0} episodes"], ["1 Folge", "{0} Folgen"])
            return t(`Works. Found: ${title}, ${items}`, `Funktioniert. Gefunden: ${title}, ${items}`)
        }
        case "partial":
            return manga
                ? t("Search works, chapters did not load.", "Suche geht, Kapitel laden nicht.")
                : t("Search works, episodes did not load.", "Suche geht, Folgen laden nicht.")
        case "no-results":
            return title
                ? t(`No results for ${title}. Try another source.`, `Keine Treffer für ${title}. Probier eine andere Quelle.`)
                : t("No results. Try another source.", "Keine Treffer. Probier eine andere Quelle.")
        case "failed":
            if (view.reason === "no-test-title") return t("Could not load a test title.", "Testtitel konnte nicht geladen werden.")
            return answer?.detail
                ? t(`Check failed. ${answer.detail}`, `Prüfung fehlgeschlagen. ${answer.detail}`)
                : t("Check failed.", "Prüfung fehlgeschlagen.")
        case "offline":
            return t("You are offline.", "Du bist offline.")
        case "timeout":
            return t("No answer in 40 seconds.", "Keine Antwort in 40 Sekunden.")
        case "needs-setup":
            return t("Needs setup first. Install it and fill in its settings.", "Muss erst eingerichtet werden. Installiere sie und fülle ihre Einstellungen aus.")
        case "human-check":
            return t("The site wants to check that you're human. Try it after installing.", "Die Seite will prüfen, ob du ein Mensch bist. Probier es nach dem Installieren.")
        case "not-checkable":
            return t("This kind of extension can't be checked.", "Diese Art Erweiterung kann nicht geprüft werden.")
    }
}

/** The source check of one extension, its result read out when it ends */
export function useExtensionSourceCheck(extension: Pick<Extension_Extension, "type" | "manifestURI">, t: Translate): SourceCheck {
    return useSourceCheck({ type: extension.type, manifestURI: extension.manifestURI }, view => sourceCheckLine(view, extension.type, t))
}

/** The check's result as one line in its tone; the words carry the meaning, the colour only backs them up */
export function SourceCheckLine({ check, type, t, className }: { check: CheckView, type: string | undefined, t: Translate, className?: string }) {
    const line = sourceCheckLine(check, type, t)
    if (!line) return null
    return (
        <Text className={cn("font-semibold", SOURCE_CHECK_TONE_CLASS[check.tone], className)}>{line}</Text>
    )
}
