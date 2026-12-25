import { useTr } from "@/lib/language/app-language"
import type { MenuPageProps } from "./menu-props"
import { Page, Choices, StreamOptionRow, OptionRow } from "./menu-rows"

export function QualityPage({ qualities, quality, qualityTexts, streamLanguages, onQuality, back, close, wide }: MenuPageProps) {
    const t = useTr()
    if (qualityTexts?.length) return (
        <Page title={t("Quality", "Qualität")} onBack={back} onClose={close}>
            <Choices>{qualityTexts.map(choice => <StreamOptionRow key={choice.quality} checked={choice.quality === quality} choice={choice} onPress={() => {
                onQuality?.(choice.quality)
                close()
            }} />)}</Choices>
        </Page>
    )
    return (
        <Page title={t("Quality", "Qualität")} onBack={back} onClose={close}>
            <Choices wide={wide}>
                {(qualities ?? []).map(q => <OptionRow key={q} checked={q === quality} label={q} note={streamLanguages?.qualityNotes?.[q]} onPress={() => {
                    onQuality?.(q)
                    close()
                }} />)}
            </Choices>
        </Page>
    )
}
