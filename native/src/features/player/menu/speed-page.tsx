import { speedName, SPEED_MAX, SPEED_MIN, SPEED_PRESETS, SPEED_STEP, stepSpeed } from "../logic/player-menu-logic"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { Slider } from "@/components/ui/slider/slider"
import { useTr } from "@/lib/language/app-language"
import Minus from "lucide-react-native/icons/minus"
import Plus from "lucide-react-native/icons/plus"
import { View } from "react-native"
import { useRealWindow } from "../logic/page-window"
import { CARD_PAD, WINDOW_PAD } from "../logic/player-window-layout"
import type { MenuPageProps } from "./menu-props"
import { Page, CARD, RoundButton, ChipRow } from "./menu-rows"

export function SpeedPage({ speed, onSpeed, back, close, width }: MenuPageProps) {
    const t = useTr()
    const { fontScale } = useRealWindow()
    return (
        <Page title={t("Playback speed", "Tempo")} onBack={back} onClose={close}>
            <View className={cn(CARD, "py-2")} style={{ paddingHorizontal: CARD_PAD }}>
                <View className="flex-row items-center justify-center gap-3">
                    <RoundButton icon={Minus} label={t("Decrease playback speed", "Langsamer")} disabled={speed <= SPEED_MIN} onPress={() => onSpeed(stepSpeed(speed, -SPEED_STEP))} />
                    <Text accessibilityLiveRegion="polite" className="text-center text-[26px] font-semibold leading-[32px]"
                        style={{ minWidth: 88 * fontScale, fontVariant: ["tabular-nums"] }}>{speedName(speed)}</Text>
                    <RoundButton icon={Plus} label={t("Increase playback speed", "Schneller")} disabled={speed >= SPEED_MAX} onPress={() => onSpeed(stepSpeed(speed, SPEED_STEP))} />
                </View>
                <Slider value={speed} min={SPEED_MIN} max={SPEED_MAX} step={SPEED_STEP} onValueChange={v => onSpeed(Math.round(v * 100) / 100)}
                    accessibilityLabel={t("Playback speed", "Tempo")} />
                <ChipRow label={t("Playback speed", "Tempo")} width={width - 2 * WINDOW_PAD - 2 * CARD_PAD} value={speed} onChange={onSpeed}
                    options={SPEED_PRESETS.map(value => ({ value, name: speedName(value) }))} />
            </View>
        </Page>
    )
}
