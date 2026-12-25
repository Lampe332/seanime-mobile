import { Text } from "@/components/ui/text/text"
import { useThemeColors } from "@/lib/theme/appearance"
import { colors } from "@/lib/theme/tokens"
import { useTr } from "@/lib/app-language"
import { Image } from "expo-image"
import RotateCw from "lucide-react-native/icons/rotate-cw"
import React from "react"
import { ActivityIndicator, PixelRatio, Pressable, View } from "react-native"
import { sharpFactor } from "./logic/reader-pages"

/*
 * One page of a chapter (chapter-page.tsx): expo-image with a spinner while it loads; a failed page tries again up to
 * three times one second apart, then shows a retry button. The page reports its picture size once loaded, so the reader
 * lays it out at its real shape. The reader sizes the page for every fit (Original too), so the picture always fills it:
 * expo-image's "none" draws in raw pixels and left Original a small picture in the middle of a dp-sized page.
 */
/** A page without an address waits this long before it offers to load again */
const MISSING_AFTER_MS = 5000

export const ChapterPage = React.memo(function ChapterPage({ url, headers, index, width, height, onSize, onLoaded, onRetry, recycle, waits = false, zoomed = false }: {
    url: string | undefined
    /** Headers the picture needs, given straight to it (area manga on, §4n) */
    headers?: Record<string, string>
    index: number
    width: number
    height: number
    onSize?: (index: number, size: { width: number, height: number }) => void
    onLoaded?: (index: number) => void
    /** "Load the page again" was tapped: the reader asks for the addresses again, a new one starts the page over */
    onRetry?: () => void
    /** FlashList reuses the view: a new page must not show the previous one's picture for a frame */
    recycle?: boolean
    /** Mounted ahead, not on the screen yet */
    waits?: boolean
    /** A gesture enlarges the page: it is loaded at a higher resolution */
    zoomed?: boolean
}) {
    const t = useTr()
    const themed = useThemeColors()
    const [attempt, setAttempt] = React.useState(0)
    const [failed, setFailed] = React.useState(false)
    const [loaded, setLoaded] = React.useState(false)
    const [sharpFailed, setSharpFailed] = React.useState(false)
    // a new page (or a new address) starts over
    const [shownUrl, setShownUrl] = React.useState(url)
    if (shownUrl !== url) {
        setShownUrl(url)
        setAttempt(0)
        setFailed(false)
        setLoaded(false)
        setSharpFailed(false)
    }
    // a page that failed while it waited gets its tries again once it is on the screen
    const [waited, setWaited] = React.useState(waits)
    if (waited !== waits) {
        setWaited(waits)
        if (!waits && failed && attempt >= 3) {
            setFailed(false)
            setAttempt(0)
        }
    }
    // no address for the page (4.3.1): after a while it shows the retry button instead of an endless spinner
    const [missing, setMissing] = React.useState(false)
    React.useEffect(() => {
        if (url) {
            setMissing(false)
            return
        }
        const timer = setTimeout(() => setMissing(true), MISSING_AFTER_MS)
        return () => clearTimeout(timer)
    }, [url, attempt])
    React.useEffect(() => {
        if (!failed || attempt >= 3) return
        const timer = setTimeout(() => {
            setFailed(false)
            setAttempt(a => a + 1)
        }, 1000)
        return () => clearTimeout(timer)
    }, [failed, attempt])

    // drawn larger and scaled back to its place: the picture on the screen stays until the sharper one is there
    const sharp = zoomed && loaded && !sharpFailed ? sharpFactor(width, height, PixelRatio.get()) : 1
    const givenUp = (failed && attempt >= 3) || (!url && missing)
    return <View style={{ width, height }} className="items-center justify-center">
        {!!url && <Image
            key={attempt}
            source={headers ? { uri: url, headers } : url}
            recyclingKey={recycle ? `${url}#${attempt}` : undefined}
            contentFit="contain"
            cachePolicy="memory-disk"
            style={sharp === 1 ? { width, height } : {
                position: "absolute", width: width * sharp, height: height * sharp, left: width * (1 - sharp) / 2, top: height * (1 - sharp) / 2, transform: [{ scale: 1 / sharp }],
            }}
            accessibilityLabel={t(`Page ${index + 1}`, `Seite ${index + 1}`)}
            accessibilityIgnoresInvertColors
            onLoad={event => {
                // the sharper picture of a zoomed page is no new page
                if (sharp !== 1) return
                setLoaded(true)
                onSize?.(index, { width: event.source.width, height: event.source.height })
                onLoaded?.(index)
            }}
            // the sharper picture did not come: the page goes on as it was
            onError={() => sharp === 1 ? setFailed(true) : setSharpFailed(true)}
        />}
        {!givenUp && (!url || !loaded) && <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
            <ActivityIndicator color={colors.smTextMuted} />
        </View>}
        {givenUp && <View className="absolute inset-0 items-center justify-center">
            <Pressable accessibilityRole="button" accessibilityLabel={t("Load the page again", "Seite erneut laden")} onPress={() => {
                setFailed(false)
                setMissing(false)
                setAttempt(a => a + 1)
                onRetry?.()
            }} className="min-h-12 flex-row items-center justify-center gap-2 rounded-full border border-sm-line-strong bg-sm-surface-control px-4 py-2 active:bg-sm-surface-raised">
                <RotateCw size={18} color={themed.smText} />
                <Text className="shrink text-sm font-semibold">{t("Load the page again", "Seite erneut laden")}</Text>
            </Pressable>
        </View>}
    </View>
})
