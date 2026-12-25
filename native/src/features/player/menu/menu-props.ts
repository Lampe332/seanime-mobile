import type { SubtitleKind } from "../logic/player-menu-logic"
import type { PlayerTrack } from "../logic/player-logic"
import type { StreamChoice } from "@/features/onlinestream/logic/onlinestream-source"
import type { StreamLanguages } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import type { KeepState } from "../logic/keep-stream"

export type PlayerMenuPage = "main" | "languages" | "quality" | "speed" | "fit" | "boost" | "sleep" | "advanced" | "external"

/** The tapped bar button, in the player's coordinates */
export type MenuAnchor = { x: number, y: number, width: number, height: number }

export type PlayerMenuProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    page: PlayerMenuPage
    onPageChange: (page: PlayerMenuPage) => void
    anchor: MenuAnchor | null
    tracks: PlayerTrack[]
    audioId: number
    subId: number
    /** which look the playing subtitle takes: its own style override (ASS) or the caption style (plain); null = pictures or none */
    subtitleKind: SubtitleKind | null
    /** how many styles the playing ASS track has (assStyleCount); with several its colours cannot be changed */
    assStyles?: number
    onAudio: (track: PlayerTrack) => void
    /** the languages the online stream's other sources have: they stand in the "Audio" list too */
    streamLanguages?: StreamLanguages
    /** one of them was picked: its source takes over at the same place */
    onStreamLanguage?: (lang: string) => void
    onSubtitle: (track: PlayerTrack | null) => void
    /** a language this episode does not have was chosen for the next ones (`lang` is its first code) */
    onWishLanguage?: (type: "audio" | "sub", lang: string) => void
    speed: number
    onSpeed: (speed: number) => void
    onExternal: (packageName: string) => void
    qualities?: string[]
    quality?: string
    /** a stream addon's streams: the page lists them with the addon's full name and description */
    qualityTexts?: StreamChoice[]
    onQuality?: (quality: string) => void
    onSave?: () => void
    saving?: boolean
    /** "Keep in library": only while a torrent stream plays (keep-stream.ts) */
    onKeep?: () => void
    keepState?: KeepState
    /** called before a "Translate subtitles" setting is written (the player may start a translation) */
    onTranslateSettings?: () => void
    /** the player's own volume, 0 to 1 as stored (0 while muted) */
    volume?: { value: number, set: (value: number) => void }
    onPictureInPicture?: () => void
    onCast?: () => void
}

export type MenuPageProps = PlayerMenuProps & {
    /** absent on the page the menu was opened on */
    back?: () => void
    close: () => void
    /** columns side by side */
    wide: boolean
    /** the window's */
    width: number
}
