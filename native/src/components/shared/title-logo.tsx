import { useImageFade } from "@/components/ui/core/image-fade"
import { titleLogoShown } from "@/lib/helpers/media-images"
import { getImageUrl } from "@/lib/server/assets"
import { Image } from "expo-image"
import React from "react"
import { type AccessibilityRole, type DimensionValue, View } from "react-native"

/*
 * An anime's title as ani.zip's Clearlogo (TheTVDB, a transparent PNG drawn as delivered) where heroes and the anime page
 * show its name. The box is reserved at its full size before the logo arrives, so it fades in without moving anything;
 * the logo sits bottom left like the text, a soft shadow keeps light logos readable on bright pictures. No logo, or one
 * that fails to load: the title text (`children`). Until the logo has drawn, the text stands in its box, so a logo that is
 * slow or never arrives still leaves the title readable. The title stays the box's name for screen readers.
 */

/** The shadow under the logo: follows its outline (alpha), not the box */
const LOGO_SHADOW = "drop-shadow(0px 1px 4px rgba(0, 0, 0, 0.6))"

export function TitleLogo({ logo, title, width = "70%", height = 72, role, children }: {
    /** The kept logo (keptHeroBackdrop / keptTitleLogo); "" = text */
    logo: string
    title: string
    /** The largest the logo may be; it keeps its own proportions inside */
    width?: DimensionValue
    height?: number
    role?: AccessibilityRole
    /** The title text, shown without a logo */
    children: React.ReactNode
}) {
    const fade = useImageFade()
    const [failed, setFailed] = React.useState("")
    const [loaded, setLoaded] = React.useState("")
    if (!titleLogoShown(logo, failed === logo)) return <>{children}</>
    return (
        <View accessible accessibilityRole={role} accessibilityLabel={title} style={{ width, height, justifyContent: "flex-end" }}>
            {loaded !== logo && <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>{children}</View>}
            <View style={{ width: "100%", height: "100%", filter: LOGO_SHADOW }}>
                <Image source={getImageUrl(logo)} recyclingKey={logo} cachePolicy="memory-disk" contentFit="contain" contentPosition="left bottom"
                    transition={fade} onLoad={() => setLoaded(logo)} onError={() => setFailed(logo)} style={{ width: "100%", height: "100%" }}
                    accessibilityIgnoresInvertColors />
            </View>
        </View>
    )
}
