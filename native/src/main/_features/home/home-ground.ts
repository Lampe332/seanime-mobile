import { useGlass } from "@/components/ui/glass/glass-surface"
import { usePalette } from "@/lib/theme/appearance"
import { atom, useAtomValue } from "jotai"
import { useWindowDimensions } from "react-native"
import { homeGround } from "./home-hero-model"

/** The cover colour of the hero page in view (null without the hero or with part "cover-color" Classic) */
export const homeHeroColorAtom = atom<string | null>(null)

/** Home's own ground at `y` dp below the top of its content (phones: the tint, with glass under it the screen's light), for pictures that fade into it */
export function useHomeGround(tinted: boolean) {
    const palette = usePalette()
    const { on: glass } = useGlass()
    const { height } = useWindowDimensions()
    const cover = useAtomValue(homeHeroColorAtom)
    return (y: number) => homeGround(y, { palette, cover, glass, tinted, screen: height })
}
