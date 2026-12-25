import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { plainDescription } from "@/features/media/logic/media-labels"

const PARAGRAPH = "mb-[14.4px] text-sm leading-[22.4px] text-sm-text-muted"

/** Top of About on the anime and manga page: the titles not shown above, then the synopsis (`titlesOnly`: the page shows it itself) */
export function EntryAboutText({ title, english, romaji, description, titlesOnly }: {
    title: string
    english?: string | null
    romaji?: string | null
    description?: string | null
    titlesOnly?: boolean
}) {
    const t = useTr()
    const otherEnglish = !!english && english !== title
    const otherRomaji = !!romaji && romaji !== title
    return <>
        {(otherEnglish || otherRomaji) && <Text className="mb-1 mt-1 text-[13px] font-semibold text-sm-text-subtle">{t("Other titles", "Andere Titel")}</Text>}
        {otherEnglish && <Text className={PARAGRAPH}>{english}</Text>}
        {otherRomaji && romaji !== english && <Text className={PARAGRAPH}>{romaji}</Text>}
        {!titlesOnly && <Text className={PARAGRAPH}>{plainDescription(description) || t("No description available.", "Keine Beschreibung verfügbar.")}</Text>}
    </>
}
