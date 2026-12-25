import { atomWithStorage } from "@/lib/storage"
import { type MediaCorePreferences, mediaCorePreferencesAtom } from "@/main/_features/media-core/media-core-preferences"
import { atom } from "jotai"

export type VideoCoreSettings = {
    preferredSubtitleLanguage: string
    preferredSubtitleBlacklist: string
    preferredAudioLanguage: string
    /** the user picked the audio language; the factory setting does not count as a choice */
    preferredAudioChosen?: boolean
    /** seconds */
    subtitleDelay: number
    /** steps up or down, 2 % of the picture each, -2 to 5 */
    subtitleHeight: number
    /** size of ASS subtitles; the others use captionCustomization.fontSize */
    subtitleScale: number
    videoEnhancement: {
        enabled: boolean
        /** 0.8 to 1.2 */
        contrast: number
        /** 0.8 to 1.3 */
        saturation: number
        /** 0.9 to 1.1 */
        brightness: number
    }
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

/** contain = whole picture, cover = zoomed and cropped, fill = stretched */
export type VideoCoreFit = "contain" | "cover" | "fill"

export const vc_initialSettings: VideoCoreSettings = {
    preferredSubtitleLanguage: "en,eng,english",
    preferredSubtitleBlacklist: "",
    preferredAudioLanguage: "jpn,jp,jap,japanese",
    subtitleDelay: 0,
    subtitleHeight: 0,
    subtitleScale: 1,
    videoEnhancement: { enabled: true, contrast: 1.05, saturation: 1.1, brightness: 1.02 },
    subtitleCustomization: { enabled: false },
    captionCustomization: {},
}

const storedSettingsAtom = atomWithStorage<Partial<VideoCoreSettings>>("sea-video-core-settings", vc_initialSettings)

/** Settings saved by an older version lack the newer fields, so the defaults lie beneath them at both levels. */
export const vc_settings = atom(
    (get): VideoCoreSettings => {
        const stored = get(storedSettingsAtom)
        return {
            ...vc_initialSettings,
            ...stored,
            videoEnhancement: { ...vc_initialSettings.videoEnhancement, ...stored.videoEnhancement },
            subtitleCustomization: { ...vc_initialSettings.subtitleCustomization, ...stored.subtitleCustomization },
            captionCustomization: { ...vc_initialSettings.captionCustomization, ...stored.captionCustomization },
        }
    },
    (_get, set, settings: VideoCoreSettings) => set(storedSettingsAtom, settings),
)

export const vc_highlightOPEDChaptersAtom = atomWithStorage<boolean>("sea-video-core-highlight-op-ed-chapters", true)
export const vc_beautifyImageAtom = atomWithStorage<boolean>("sea-video-core-increase-saturation", false)
export const vc_videoFitAtom = atomWithStorage<VideoCoreFit>("sea-video-core-video-fit", "contain")

/** When playback stops: a time in ms, the end of the episode, or never */
export const vc_sleepTimerAtom = atom<number | "episode" | null>(null)

/** One field of the shared player preferences as an atom of its own */
function preferenceAtom<K extends keyof MediaCorePreferences>(field: K) {
    type Value = MediaCorePreferences[K]
    return atom(
        get => get(mediaCorePreferencesAtom)[field],
        (_get, set, next: Value | ((previous: Value) => Value)) => set(mediaCorePreferencesAtom, all => ({
            ...all,
            [field]: typeof next === "function" ? next(all[field]) : next,
        })),
    )
}

export const vc_autoNextAtom = preferenceAtom("autoNext")
export const vc_autoPlayVideoAtom = preferenceAtom("autoPlay")
export const vc_autoSkipOPEDAtom = preferenceAtom("autoSkip")
export const vc_storedVolumeAtom = preferenceAtom("volume")
export const vc_storedVolumeBoostAtom = preferenceAtom("volumeBoost")
export const vc_storedMutedAtom = preferenceAtom("muted")
export const vc_storedPlaybackRateAtom = preferenceAtom("playbackRate")
