import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"

import { accentRgba, glowGround } from "@/lib/theme/palette"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { usePart } from "@/lib/theme/use-ui-settings"
import { useHomeBanner } from "@/lib/theme/banner-presets"
import type { BannerSource } from "@/lib/theme/home-banner"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { useRouter } from "@/lib/navigation"
import { searchHeadLink } from "@/features/search/logic/search-phone"
import { Image } from "expo-image"
import Search from "lucide-react-native/icons/search"
import React from "react"
import { Pressable, View } from "react-native"
import { pageTop } from "@/components/shared/page-top"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useHomeGround } from "./logic/home-ground"
import { homeBannerOpacity, homeBannerPosition } from "./logic/home-layout"

/*
 * Android Home's head (home-mobile-header.tsx + home-mobile.css [data-home-navbar]): the small "Seanime" over the title
 * "Home", the actions on the right as plain 48dp icons. Phones show the banner image of Settings > Appearance behind it;
 * tablets do not (removed in 2.0.33), and the rail already shows the app's mark, so the small "Seanime" goes too.
 */
export function HomeMobileHeader({ actions }: { actions?: React.ReactNode }) {
    const t = useTr()
    const { rail } = useTabletLayout()
    const top = pageTop(useSafeAreaInsets().top, rail)
    const ts = useThemeSettings()
    const banner = useHomeBanner()
    const image = rail ? undefined : banner
    // the New hero right below covers what the banner lets hang under the head: there its fade ends with the head (O1)
    const heroBelow = usePart("home-header") === "new"

    return (
        // the same top as every page (page-top.ts); a banner still reaches up to the edge behind it
        <View style={{ paddingTop: top }} className="px-4">
            {!!image && <HomeBanner image={image} top={top} opacity={homeBannerOpacity(ts.libraryScreenCustomBannerOpacity)} position={ts.libraryScreenCustomBannerPosition} bleed={heroBelow ? 0 : BANNER_BLEED} />}
            {/* With a banner the head gets the height of a picture strip; title and actions sit at its foot. */}
            <View className={cn("flex-row flex-wrap justify-between gap-x-3 gap-y-1 pb-1", !rail && "pt-2", image ? "min-h-36 items-end pb-3" : "items-center")}>
                <View className="min-w-0 shrink">
                    {!rail && <Text className="text-[11px] font-semibold uppercase tracking-[1.3px] text-sm-accent opacity-85">Seanime Mobile</Text>}
                    <Text accessibilityRole="header" className="mt-[2px] text-[28px] font-bold leading-[32px] tracking-[-0.84px]">{t("Home", "Startseite")}</Text>
                </View>
                {!!actions && <View className="ml-auto max-w-full flex-row flex-wrap items-center justify-end"><OverPicture value={!!image}>{actions}</OverPicture></View>}
            </View>
        </View>
    )
}

/** The head's actions stand over the banner: their icons take the full text colour, the muted one drowned in a bright photo (O3) */
const OverPicture = React.createContext(false)

/** How far the banner reaches below the head: its fade ends under the first row, so no edge shows where the head ends. */
const BANNER_BLEED = 40
/** An eased fade (clear, then slow, fast, slow): a straight two-stop fade shows a band where it starts and ends */
const BANNER_FADE: readonly (readonly [number, number])[] = [[0, 44], [0.1, 56], [0.26, 66], [0.48, 76], [0.72, 86], [0.9, 94], [1, 100]]
/** The scrims over the banner: under the title (::after) and under the status bar */
const DARK_SCRIM = {
    title: "linear-gradient(90deg, rgba(12,12,14,0.62), rgba(12,12,14,0.44) 50%, rgba(12,12,14,0.48))",
    status: "linear-gradient(180deg, rgba(12,12,14,0.45), rgba(12,12,14,0))",
}
/** The light mode's scrim is the page's ground with the tint that stands behind the title */
const LIFT_TINT = 0.085
const lightScrim = (ground: string) => ({
    title: `linear-gradient(90deg, rgba(${ground},0.8), rgba(${ground},0.48) 70%, rgba(${ground},0.58))`,
    status: `linear-gradient(180deg, rgba(${ground},0.62), rgba(${ground},0))`,
})

/**
 * The banner behind the head: one still picture cropped by the stored position, at the stored opacity, darkened under the
 * text and faded into the page at the bottom (AMOLED black, otherwise the tinted ground). It reaches up under the status
 * bar and a little below the head. It fades in once loaded (opacity only, 320 ms). A bundled picture, the own photo on
 * this device or an old image link (home-banner.ts).
 */
function HomeBanner({ image, top, opacity, position, bleed }: { image: BannerSource, top: number, opacity: number, position?: string, bleed: number }) {
    const palette = usePalette()
    // the fade lands on the page's own ground where the banner ends
    const [foot, setFoot] = React.useState(top + 156 + bleed)
    const ground = useHomeGround(true)(foot).join(",")
    const fade = `linear-gradient(180deg, ${BANNER_FADE.map(([a, at]) => `rgba(${ground},${a}) ${at}%`).join(", ")})`
    // the dark lays a dark scrim under the light title; the light lifts the picture with its own ground under the dark
    // title (and under the dark status bar icons)
    const scrim = palette.mode === "light" ? lightScrim(glowGround(LIFT_TINT, palette).join(",")) : DARK_SCRIM
    return (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            onLayout={event => setFoot(event.nativeEvent.layout.height)}
            style={{ bottom: -bleed }} className="absolute inset-x-0 top-0 overflow-hidden">
            <Image
                key={image.kind === "preset" ? image.id : image.uri}
                source={image.kind === "preset" ? image.asset : image.uri}
                contentFit="cover"
                contentPosition={homeBannerPosition(position)}
                transition={{ duration: 320, effect: "cross-dissolve" }}
                style={{ position: "absolute", inset: 0, opacity }}
            />
            {/* the scrim under the title (::after) */}
            <View className="absolute inset-0" style={{ backgroundImage: scrim.title }} />
            {/* the status bar's icons stay legible over a bright picture */}
            <View className="absolute inset-x-0 top-0" style={{ height: top + 24, backgroundImage: scrim.status }} />
            {/* React Native has no mask-image: the lower half fades into the page's ground instead of to transparent */}
            <View className="absolute inset-0" style={{ backgroundImage: fade }} />
        </View>
    )
}

/**
 * Search in a page head (Home, Discover; 4.2.0): Search left the default bar, so its magnifier sits where the page starts.
 * The same 48dp icon (a word pill on a tablet) as the other head actions. `href`: "/search" or "/search?type=manga".
 */
export function SearchHeadAction({ href }: { href: string }) {
    const t = useTr()
    const router = useRouter()
    // each tap lands in the search field; a link with params replaces the open search once per tap (searchHeadLink)
    const { rail } = useTabletLayout()
    const palette = useThemeColors()
    const ground = usePalette()
    // 4.5.1 (Nick): a real button, framed like the bottom bar (its line and ground), at the far right of the head; the bare
    // magnifier was hard to see over the banner
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Search", "Suche")}
            onPress={() => router.push(searchHeadLink(href, Date.now()))}
            // the pressed colour and the round shape in the style, not as an active: class: a background switched on by a
            // class lost the rounding on Android and stayed on after the tap opened Search (S22, 4.5.1)
            // 4.6.0 (Nick): a rounded square framed in the app's accent colour (Settings > Appearance), its ground lightly
            // tinted with it and the magnifier in it, as tall as the neighbours (48dp)
            style={({ pressed }) => ({ borderRadius: 14, borderWidth: 1.5, borderColor: palette.smAccent, backgroundColor: accentRgba(pressed ? 0.26 : 0.14, ground) })}
            className={cn("ml-1 h-12 min-w-12 flex-row items-center justify-center", rail && "gap-2 pl-3.5 pr-[18px]")}
        >
            <Search size={rail ? 18 : 22} color={palette.smAccent} strokeWidth={2.25} />
            {rail && <Text className="text-sm font-semibold text-sm-text">{t("Search", "Suche")}</Text>}
        </Pressable>
    )
}

/**
 * Playlists, Library and Customize: plain 48dp icon actions without frames; on a tablet the icon and its word as one pill
 * (TabletLabel). A dot marks the icon while something waits.
 */
export function HomeHeaderAction({ icon: Icon, label, accessibilityLabel, dot, onPress }: {
    icon: React.ComponentType<{ size?: number, color?: string }>
    label: string
    accessibilityLabel?: string
    dot?: boolean
    onPress: () => void
}) {
    const colors = useThemeColors()
    const { rail } = useTabletLayout()
    const overPicture = React.useContext(OverPicture)
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? label}
            onPress={onPress}
            className={cn("h-12 min-w-12 flex-row items-center justify-center rounded-full active:bg-sm-surface-control", rail && "gap-2 pl-3.5 pr-[18px]")}
        >
            <Icon size={rail ? 18 : 22} color={overPicture ? colors.smText : colors.smTextMuted} />
            {rail && <Text className="text-sm font-semibold text-sm-text-muted">{label}</Text>}
            {dot && <View style={rail ? { top: 10, left: 14 + 15 } : { top: 11, right: 11 }} className="absolute h-2 w-2 rounded-full bg-sm-accent" />}
        </Pressable>
    )
}
