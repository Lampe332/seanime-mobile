import {
    CAPTION_BACKGROUND_OPACITIES,
    CAPTION_SHADOWS,
    captionLook,
    type MenuOption,
    optionText,
    SUBTITLE_OUTLINES,
    type SubtitleKind,
    subtitleLook,
    withCaptionLook,
    withSubtitleLook,
} from "../logic/player-menu-logic"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { appLanguageAtom, useTr } from "@/lib/language/app-language"
import { formatNumber } from "@/lib/i18n/format"
import { useThemeColors } from "@/lib/theme/appearance"
import type { VideoCoreSettings } from "@/features/player/logic/video-core.atoms"
import { useAtomValue } from "jotai"
import ArrowDown from "lucide-react-native/icons/arrow-down"
import ArrowUp from "lucide-react-native/icons/arrow-up"
import Minus from "lucide-react-native/icons/minus"
import Plus from "lucide-react-native/icons/plus"
import React from "react"
import { Pressable, View } from "react-native"
import { deviceScreen } from "../logic/device-screen"
import { useRealWindow } from "../logic/page-window"
import {
    CARD_PAD,
    CHIP_GAP,
    HEIGHT_MAX,
    HEIGHT_MIN,
    LOOK_COLORS,
    LOOK_GAP,
    lookLayout,
    lookRows,
    type MenuWindow,
    sizePercent,
    stepDelay,
    stepHeight,
    stepPercent,
    switchRoom,
    valueWidth,
    WINDOW_PAD,
    WINDOW_ROW,
    withSizePercent,
} from "../logic/player-window-layout"
import { Chip, ChipRow, Group, type RoundButtonProps, RoundButton, Toggle } from "./menu-rows"

type LookProps = {
    settings: VideoCoreSettings
    onChange: (settings: VideoCoreSettings) => void
    kind: SubtitleKind | null
}

/** Size, height, delay, colour, background and shadow (ASS: outline); every tap shows on the picture at once */
export function LookRows({ area, settings, onChange, kind, playing, assStyles }: LookProps & { area: MenuWindow, playing: boolean, assStyles: number }) {
    const t = useTr()
    const language = useAtomValue(appLanguageAtom)
    const wide = area.kind === "wide"
    const { fontScale } = useRealWindow()
    const works = lookRows(kind, playing, assStyles)
    const ass = kind === "ass"
    const caption = captionLook(settings)
    const style = subtitleLook(settings)
    // an ASS track keeps its own colours until one is chosen here
    const setStyle = (patch: Partial<typeof style>) => onChange(withSubtitleLook(settings, { ...patch, enabled: true }))
    const setCaption = (patch: Partial<typeof caption>) => onChange(withCaptionLook(settings, patch))

    const screen = deviceScreen()
    const percent = sizePercent(settings, kind, screen)
    const smaller = stepPercent(percent, -1)
    const larger = stepPercent(percent, 1)
    const setPercent = (value: number | null) => value !== null && onChange(withSizePercent(settings, kind, value, screen))
    const height = settings.subtitleHeight ?? 0
    const lower = stepHeight(height, -1)
    const higher = stepHeight(height, 1)
    const heightText = (value: number) => value > 0 ? `+${value}` : `${value}`.replace("-", "−")
    const setHeight = (value: number | null) => value !== null && onChange({ ...settings, subtitleHeight: value })
    const delay = settings.subtitleDelay ?? 0

    const labels = { size: t("[subtitle] Size", "Größe"), height: t("Subtitle height", "Höhe"), delay: t("Delay", "Versatz") }
    const text = {
        colour: t("Text color", "Textfarbe"), background: t("[subtitle] Background", "Hintergrund"), shadow: ass ? t("Outline", "Kontur") : t("Shadow", "Schatten"),
        bold: t("Bold", "Fett"), none: t("None", "Ohne"),
    }
    const layout = lookLayout({
        labels: { size: labels.size, height: labels.height, rows: [labels.delay, text.colour, text.background, text.shadow] },
        width: (wide ? area.lookWidth : area.width - 2 * WINDOW_PAD) - 2 * CARD_PAD, wide, fontScale,
    })
    const size = (
        <Stepper value={`${percent} %`} disabled={!works.size}
            down={{ icon: Minus, label: `${labels.size}, ${smaller ?? percent} %`, disabled: smaller === null, onPress: () => setPercent(smaller) }}
            up={{ icon: Plus, label: `${labels.size}, ${larger ?? percent} %`, disabled: larger === null, onPress: () => setPercent(larger) }} />
    )
    const place = (
        <Stepper value={heightText(height)} disabled={!works.place}
            down={{ icon: ArrowDown, label: `${labels.height}, ${lower ?? HEIGHT_MIN}`, disabled: lower === null, onPress: () => setHeight(lower) }}
            up={{ icon: ArrowUp, label: `${labels.height}, ${higher ?? HEIGHT_MAX}`, disabled: higher === null, onPress: () => setHeight(higher) }} />
    )
    const delayStep = (step: number) => {
        const name = `${step < 0 ? "−" : "+"}${formatNumber(Math.abs(step), language, 1)}`
        return <Chip key={step} name={name} label={`${labels.delay}, ${name} s`} disabled={!works.place} style={{ flex: 1 }}
            onPress={() => onChange({ ...settings, subtitleDelay: stepDelay(delay, step) })} />
    }

    // a line on its own box has no shadow (mpv)
    const noShadow = !works.style || (!ass && caption.backgroundOpacity > 0)
    const shadowWidth = layout.control - (wide ? switchRoom(text.bold, fontScale) : 0)
    const names = <T extends number>(options: MenuOption<T>[]) => options.map(option => ({ value: option.value, name: option.value === 0 ? text.none : optionText(option, t) }))
    const shadow = ass
        ? <ChipRow label={text.shadow} width={shadowWidth} options={names(SUBTITLE_OUTLINES)} value={style.enabled ? style.outline : null} disabled={!works.style} onChange={outline => setStyle({ outline })} />
        : <ChipRow label={t("Text shadow", "Textschatten")} width={shadowWidth} options={names(CAPTION_SHADOWS)} value={caption.textShadow} disabled={noShadow} onChange={textShadow => setCaption({ textShadow })} />
    const colour = ass ? (style.enabled ? style.primaryColor : null) : caption.textColor
    const bold = <BoldSwitch settings={settings} onChange={onChange} kind={kind} disabled={!works.style} row={!wide} />
    return (
        <Group>
            {layout.size !== null ? (
                <View className="flex-row items-center" style={{ minHeight: WINDOW_ROW, columnGap: LOOK_GAP, paddingHorizontal: CARD_PAD }}>
                    <LookLabel style={{ minWidth: layout.size, flexShrink: 0 }} disabled={!works.size}>{labels.size}</LookLabel>
                    {size}
                    <LookLabel style={{ flex: 1, textAlign: "right" }} disabled={!works.place}>{labels.height}</LookLabel>
                    {place}
                </View>
            ) : [
                <LookRow key="size" label={labels.size} disabled={!works.size} end>{size}</LookRow>,
                <LookRow key="height" label={labels.height} disabled={!works.place} end>{place}</LookRow>,
            ]}
            <LookRow label={labels.delay} width={layout.label} disabled={!works.place}>
                <View className="min-w-0 flex-1 flex-row items-center" style={{ columnGap: CHIP_GAP }}>
                    {[-0.5, -0.1].map(delayStep)}
                    <Text accessibilityLiveRegion="polite" className="text-center text-sm font-semibold" style={{ width: valueWidth(fontScale), fontVariant: ["tabular-nums"] }}>{formatNumber(delay, language, 1).replace("-", "−")} s</Text>
                    {[0.1, 0.5].map(delayStep)}
                </View>
            </LookRow>
            <LookRow label={text.colour} width={layout.label} disabled={!works.style}>
                <View accessibilityRole="radiogroup" className="flex-1 flex-row flex-wrap">
                    {LOOK_COLORS.map(option => (
                        <ColourField key={option.value} color={option.value} label={optionText(option, t)} width={layout.control >= 8 * 38 ? "12.5%" : "25%"}
                            checked={colour?.toUpperCase() === option.value} disabled={!works.style}
                            onPress={() => ass ? setStyle({ primaryColor: option.value }) : setCaption({ textColor: option.value })} />
                    ))}
                </View>
            </LookRow>
            {works.background && (
                <LookRow label={text.background} width={layout.label} disabled={!works.style}>
                    <ChipRow label={text.background} width={layout.control} value={caption.backgroundOpacity} disabled={!works.style}
                        options={CAPTION_BACKGROUND_OPACITIES.map(({ value }) => ({ value, name: value === 0 ? text.none : `${Math.round(value * 100)} %` }))}
                        onChange={backgroundOpacity => setCaption({ backgroundOpacity })} />
                </LookRow>
            )}
            <LookRow label={text.shadow} width={layout.label} disabled={!works.style}>
                <View className="min-w-0 flex-1" style={{ opacity: noShadow && works.style ? 0.4 : 1 }}>{shadow}</View>
                {wide && bold}
            </LookRow>
            {!wide && bold}
            {works.own && (
                <Text className="my-2 text-[13px] leading-[18px] text-sm-text-muted" style={{ marginHorizontal: CARD_PAD }}>
                    {t("This episode has its own subtitle look. Size, height and delay still work.",
                        "Diese Folge bringt ihr eigenes Aussehen mit. Größe, Höhe und Versatz wirken trotzdem.")}
                </Text>
            )}
        </Group>
    )
}

function LookLabel({ children, disabled, style }: { children: React.ReactNode, disabled?: boolean, style: { width?: number, minWidth?: number, flexShrink?: number, flex?: number, textAlign?: "right" } }) {
    return <Text numberOfLines={2} className="text-sm leading-[17px] text-sm-text-muted" style={[style, { opacity: disabled ? 0.4 : 1 }]}>{children}</Text>
}

/** A labelled row of the look; `width` = label in its own column (null = above the control), `end` = the control at the right edge */
function LookRow({ label, width, disabled, end, children }: { label: string, width?: number | null, disabled?: boolean, end?: boolean, children: React.ReactNode }) {
    const above = !end && width === null
    return (
        <View className={above ? "pt-2" : "flex-row items-center"} style={{ minHeight: WINDOW_ROW, columnGap: LOOK_GAP, paddingHorizontal: CARD_PAD }}>
            <LookLabel style={end ? { flex: 1 } : above ? {} : { width: width ?? undefined }} disabled={disabled}>{label}</LookLabel>
            <View className={cn("flex-row items-center", !end && !above && "min-w-0 flex-1")} style={{ opacity: disabled ? 0.4 : 1 }}>{children}</View>
        </View>
    )
}

/** − value +: the buttons say the value they lead to */
function Stepper({ value, down, up, disabled }: { value: string, down: RoundButtonProps, up: RoundButtonProps, disabled?: boolean }) {
    const { fontScale } = useRealWindow()
    return (
        <View className="flex-row items-center">
            <RoundButton {...down} disabled={down.disabled || !!disabled} />
            <Text accessibilityLiveRegion="polite" className="text-center text-sm font-semibold"
                style={{ width: valueWidth(fontScale), fontVariant: ["tabular-nums"], opacity: disabled ? 0.4 : 1 }}>{value}</Text>
            <RoundButton {...up} disabled={up.disabled || !!disabled} />
        </View>
    )
}

function ColourField({ color, label, checked, disabled, width, onPress }: { color: string, label: string, checked: boolean, disabled?: boolean, width: "12.5%" | "25%", onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked, disabled: !!disabled }} accessibilityLabel={label} disabled={disabled} onPress={onPress}
            className="h-12 items-center justify-center active:opacity-60" style={{ width }}>
            <View className="size-9 items-center justify-center rounded-full" style={{ borderWidth: 2, borderColor: checked ? colors.smAccent : "transparent" }}>
                <View className="size-[26px] rounded-full" style={{ backgroundColor: color, borderWidth: 1, borderColor: colors.smLineStrong }} />
            </View>
        </Pressable>
    )
}

/** `row` = a row of its own, else small behind the shadow */
function BoldSwitch({ settings, onChange, kind, disabled, row }: LookProps & { disabled: boolean, row: boolean }) {
    const t = useTr()
    const style = subtitleLook(settings)
    const checked = kind === "ass" ? style.enabled && !!style.bold : captionLook(settings).bold
    return (
        <Pressable accessibilityRole="switch" accessibilityLabel={t("Bold", "Fett")} accessibilityState={{ checked, disabled }} disabled={disabled}
            onPress={() => onChange(kind === "ass" ? withSubtitleLook(settings, { bold: !checked, enabled: true }) : withCaptionLook(settings, { bold: !checked }))}
            className={cn("h-12 flex-row items-center gap-2 active:opacity-60", row ? "justify-between px-3" : "pl-2")} style={disabled ? { opacity: 0.4 } : undefined}>
            <Text className="text-sm text-sm-text-muted">{t("Bold", "Fett")}</Text>
            <Toggle checked={checked} />
        </Pressable>
    )
}
