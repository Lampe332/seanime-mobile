import { VideoCore_PlaybackType, VideoCore_VideoPlaybackInfo, VideoCore_VideoSource, VideoCore_VideoSubtitleTrack } from "@/api/generated/types"
import { atom } from "jotai"
import { atomWithStorage } from "@/lib/storage"
import { mediaCorePreferencesAtom } from "@/main/_features/media-core/media-core-preferences"

export type {
    VideoCore_VideoSubtitleTrack, VideoCore_PlaybackType, VideoCore_VideoSource, VideoCore_VideoPlaybackInfo,
}

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////

export type VideoCoreSettings = {
    preferredSubtitleLanguage: string
    preferredSubtitleBlacklist: string
    preferredAudioLanguage: string
    /** the user picked the audio language (the factory setting is not a choice) */
    preferredAudioChosen?: boolean
    subtitleDelay: number // in seconds
    /** Steps the subtitles stand higher (or lower) than usual, each 2 % of the picture: -2 to 5 */
    subtitleHeight: number
    /** Size of the subtitles that bring their own look (ASS); the others keep theirs in captionCustomization.fontSize */
    subtitleScale: number
    // Video enhancement settings
    videoEnhancement: {
        enabled: boolean
        contrast: number      // 0.8 - 1.2 (1.0 = default)
        saturation: number    // 0.8 - 1.3 (1.0 = default)
        brightness: number    // 0.9 - 1.1 (1.0 = default)
    }
    // Subtitle customization settings (ASS)
    subtitleCustomization: {
        enabled: boolean
        fontSize?: number
        fontName?: string
        primaryColor?: string
        outlineColor?: string
        backColor?: string
        backColorOpacity?: number
        outline?: number
        shadow?: number
        bold?: boolean
    }
    // Caption customization settings (non-ASS)
    captionCustomization: {
        fontSize?: number
        textColor?: string
        backgroundColor?: string
        backgroundOpacity?: number
        textShadow?: number
        textShadowColor?: string
        bold?: boolean
    }
}

export const vc_initialSettings: VideoCoreSettings = {
    preferredSubtitleLanguage: "en,eng,english",
    preferredSubtitleBlacklist: "",
    preferredAudioLanguage: "jpn,jp,jap,japanese",
    subtitleDelay: 0,
    subtitleHeight: 0,
    subtitleScale: 1,
    videoEnhancement: {
        enabled: true,
        contrast: 1.05,
        saturation: 1.1,
        brightness: 1.02,
    },
    subtitleCustomization: {
        enabled: false,
    },
    captionCustomization: {},
}

// Wrapped atom for backward compatibility
const vc_settingsRaw = atomWithStorage<Partial<VideoCoreSettings>>("sea-video-core-settings",
    vc_initialSettings)

export const vc_settings = atom(
    (get) => {
        const settings = get(vc_settingsRaw)
        return {
            ...vc_initialSettings,
            ...settings,
            subtitleCustomization: {
                ...vc_initialSettings.subtitleCustomization,
                ...(settings.subtitleCustomization || {}),
            },
            captionCustomization: {
                ...vc_initialSettings.captionCustomization,
                ...(settings.captionCustomization || {}),
            },
            videoEnhancement: {
                ...vc_initialSettings.videoEnhancement,
                ...(settings.videoEnhancement || {}),
            },
        } as VideoCoreSettings
    },
    (get, set, update: VideoCoreSettings) => {
        set(vc_settingsRaw, update)
    },
)

export const vc_highlightOPEDChaptersAtom = atomWithStorage("sea-video-core-highlight-op-ed-chapters", true)
export const vc_beautifyImageAtom = atomWithStorage("sea-video-core-increase-saturation", false)
/** How the picture fills the player: whole picture, zoomed to fill (crops the edges) or stretched */
export type VideoCoreFit = "contain" | "cover" | "fill"
export const vc_videoFitAtom = atomWithStorage<VideoCoreFit>("sea-video-core-video-fit", "contain")
/** Sleep timer: pause at this time (ms since epoch) or when the episode ends; null when off. Not kept across app starts. */
export const vc_sleepTimerAtom = atom<number | "episode" | null>(null)
export const vc_autoNextAtom = atom(
    (get) => get(mediaCorePreferencesAtom).autoNext,
    (get, set, newValue: boolean | ((prev: boolean) => boolean)) => {
        const current = get(mediaCorePreferencesAtom)
        const next = typeof newValue === "function" ? newValue(current.autoNext) : newValue
        set(mediaCorePreferencesAtom, { ...current, autoNext: next })
    }
)
export const vc_autoPlayVideoAtom = atom(
    (get) => get(mediaCorePreferencesAtom).autoPlay,
    (get, set, newValue: boolean | ((prev: boolean) => boolean)) => {
        const current = get(mediaCorePreferencesAtom)
        const next = typeof newValue === "function" ? newValue(current.autoPlay) : newValue
        set(mediaCorePreferencesAtom, { ...current, autoPlay: next })
    }
)
export const vc_autoSkipOPEDAtom = atom(
    (get) => get(mediaCorePreferencesAtom).autoSkip,
    (get, set, newValue: boolean | ((prev: boolean) => boolean)) => {
        const current = get(mediaCorePreferencesAtom)
        const next = typeof newValue === "function" ? newValue(current.autoSkip) : newValue
        set(mediaCorePreferencesAtom, { ...current, autoSkip: next })
    }
)
export const vc_storedVolumeAtom = atom(
    (get) => get(mediaCorePreferencesAtom).volume,
    (get, set, newValue: number | ((prev: number) => number)) => {
        const current = get(mediaCorePreferencesAtom)
        const next = typeof newValue === "function" ? newValue(current.volume) : newValue
        set(mediaCorePreferencesAtom, { ...current, volume: next })
    }
)
export const vc_storedVolumeBoostAtom = atom(
    (get) => get(mediaCorePreferencesAtom).volumeBoost,
    (get, set, newValue: number | ((prev: number) => number)) => {
        const current = get(mediaCorePreferencesAtom)
        const next = typeof newValue === "function" ? newValue(current.volumeBoost) : newValue
        set(mediaCorePreferencesAtom, { ...current, volumeBoost: next })
    }
)
export const vc_storedMutedAtom = atom(
    (get) => get(mediaCorePreferencesAtom).muted,
    (get, set, newValue: boolean | ((prev: boolean) => boolean)) => {
        const current = get(mediaCorePreferencesAtom)
        const next = typeof newValue === "function" ? newValue(current.muted) : newValue
        set(mediaCorePreferencesAtom, { ...current, muted: next })
    }
)
export const vc_storedPlaybackRateAtom = atom(
    (get) => get(mediaCorePreferencesAtom).playbackRate,
    (get, set, newValue: number | ((prev: number) => number)) => {
        const current = get(mediaCorePreferencesAtom)
        const next = typeof newValue === "function" ? newValue(current.playbackRate) : newValue
        set(mediaCorePreferencesAtom, { ...current, playbackRate: next })
    }
)
