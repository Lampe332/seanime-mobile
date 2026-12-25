import { useGlass } from "@/components/ui/glass/glass-surface"
import { useThemeColors } from "@/lib/theme/appearance"
import { showsRail } from "@/lib/device/tablet-ui"
import type { VideoCoreFit } from "@/features/player/logic/video-core.atoms"
import { useAnimatedStyle } from "react-native-reanimated"
import type { EdgeInsets } from "react-native-safe-area-context"
import { boxScroll } from "../player-box"
import { useRealWindow } from "./page-window"
import { boxFrame, boxPageWidth, pictureKeepsShape, MINI_BAR, miniFrame, miniBarSpan } from "./player-chrome"
import { useNavBarHeight } from "@/components/navigation/use-nav-items"
import { usePlayerPlace } from "./use-player-place"

/** 16:9 as large as the row around it allows: its full height, shrunk with its shape to the width (player-chrome pictureKeepsShape) */
export const SHAPED = { height: "100%", aspectRatio: 16 / 9, flexShrink: 1 } as const

export const SHAPED_ROW = { flexDirection: "row", alignItems: "center", justifyContent: "center" } as const

/** The frames of the picture and of the controls in every place */
export function usePlayerFrames({ place, pip, isTablet, landscape, window, insets, videoFit, aspect, picture, pictureAlign }: {
    place: ReturnType<typeof usePlayerPlace>
    pip: boolean
    isTablet: boolean
    landscape: boolean
    window: ReturnType<typeof useRealWindow>
    insets: EdgeInsets
    videoFit: VideoCoreFit
    aspect: number
    picture: { height: number }
    pictureAlign: number
}) {
    const { box, mini, fullscreen, settled } = place
    const colors = useThemeColors()
    // Mini player (player-chrome miniFrame): a bar above the phone's navigation bar, a card beside the tablet's rail
    const navBar = useNavBarHeight()
    const miniBox = miniFrame({ width: window.width, rail: showsRail(isTablet, window), navBar, insets })
    // One tree in every place (the mpv view is never remounted): the outer frame clips, the body carries the picture and
    // the controls. Full: both fill the window above everything. Box: the outer frame is the page's scroll area (clip), the
    // body the box, moved with the page's scroll on the UI thread. Mini: the card.
    const boxStatic = box ? boxFrame(box.geometry, 0) : null
    // turned: until the box is measured on the page as it is now, the player waits beside the window (moved, not hidden:
    // a SurfaceView ignores opacity)
    const boxClip = box && boxStatic
        ? box.pageWidth === boxPageWidth(window.width, window.height) ? boxStatic.clip : { ...boxStatic.clip, left: -2 * Math.max(window.width, window.height) }
        : null
    // Two frames on the same spot: the picture and the controls. The picture's frame never takes a zIndex: Fabric orders
    // siblings by zIndex, so a zIndex that comes and goes moves the native view (remove + insert), which takes the mpv
    // SurfaceView off the window – mpv drops its surface and the UI thread waits (240 ms in one frame per switch).
    // Full: the picture rises above the bar and the rail by elevation only (Android draws by Z), the controls take the
    // zIndex (touches go by child order) and the higher elevation, so they stay over the picture.
    // Elevation also casts a shadow (Android spot shadow, ~19 % black): the controls frame is drawn after the picture, so its
    // shadow lay on the video as grey bars at the top and bottom. Both frames rise by Z only, without a shadow.
    // glass: the mini player is level A glass (nothing is blurred over the video)
    const miniGlass = useGlass().on
    const miniOuter = { position: "absolute" as const, right: miniBox.right, bottom: miniBox.bottom, ...miniBarSpan(miniBox, window), height: miniBox.height, borderRadius: 14, overflow: "hidden" as const }
    const fill = { position: "absolute" as const, left: 0, top: 0, right: 0, bottom: 0 }
    const pictureOuterStyle = mini
        ? { ...miniOuter, backgroundColor: miniGlass ? "transparent" : colors.smSurfaceRaised }
        : boxClip
            ? { position: "absolute" as const, ...boxClip, overflow: "hidden" as const }
            : { ...fill, ...SHAPED_ROW, backgroundColor: "#000", elevation: 50, shadowColor: "transparent" }
    const controlsOuterStyle = mini
        ? miniOuter
        : boxClip
            ? { position: "absolute" as const, ...boxClip, overflow: "hidden" as const }
            : { ...fill, zIndex: 50, elevation: 51, shadowColor: "transparent" }
    const bodyStyle = boxStatic
        ? { position: "absolute" as const, left: boxStatic.box.left, top: 0, width: boxStatic.box.width, height: boxStatic.box.height }
        : fill
    const keepsShape = !pip && pictureKeepsShape({ full: fullscreen, isTablet, settled, landscape, fit: videoFit, aspect })
    // the frame has no strip of its own for mpv to move the picture in (pictureAlign), so on a tablet the frame moves
    const shaped = isTablet && pictureAlign ? [SHAPED, { top: pictureAlign * (window.height - picture.height) / 2 }] : SHAPED
    const geometry = box?.geometry ?? null
    const pictureMotion = useAnimatedStyle(() => {
        if (!geometry) return { transform: [{ translateY: 0 }] }
        return { transform: [{ translateY: boxFrame(geometry, boxScroll.value).box.top }] }
    }, [geometry])
    const bodyMotion = useAnimatedStyle(() => {
        if (!geometry) return { transform: [{ translateY: 0 }] }
        return { transform: [{ translateY: boxFrame(geometry, boxScroll.value).box.top }] }
    }, [geometry])
    // the picture keeps square corners (a SurfaceView ignores rounding), so in the mini player it sits inside the card's padding
    const videoStyle = mini
        ? { position: "absolute" as const, left: MINI_BAR.pad, top: MINI_BAR.pad, width: miniBox.video.width, height: miniBox.video.height, backgroundColor: "#000" }
        : fill

    return { miniBox, pictureOuterStyle, controlsOuterStyle, bodyStyle, keepsShape, shaped, pictureMotion, bodyMotion, videoStyle }
}
