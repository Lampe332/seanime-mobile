import { useTr } from "@/lib/language/app-language"
import { ANDROID_PLAYER_PRESETS } from "@/lib/external-player-link/android-player-presets"
import ExternalLink from "lucide-react-native/icons/external-link"
import type { MenuPageProps } from "./menu-props"
import { Page, Para, Choices, ActionRow } from "./menu-rows"

export function ExternalPage({ onExternal, back, close, wide }: MenuPageProps) {
    const t = useTr()
    return (
        <Page title={t("Open in another player", "In anderem Player öffnen")} onBack={back} onClose={close}>
            <Para className="mx-3 mb-2">{t("Playback pauses here. The other app plays the same stream.", "Die Wiedergabe pausiert hier. Die andere App spielt denselben Stream.")}</Para>
            <Choices wide={wide}>
                {ANDROID_PLAYER_PRESETS.map(preset => (
                    <ActionRow key={preset.packageName} icon={ExternalLink} label={preset.name} onPress={() => onExternal(preset.packageName)} />
                ))}
            </Choices>
        </Page>
    )
}
