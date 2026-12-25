import type { AL_BaseAnime } from "@/api/generated/types"
import { atomWithStorage } from "@/lib/storage"
import type { ThemeSettingsHook } from "@/lib/theme/theme-hooks"
import { useAtomValue } from "jotai/react"

type SpoilerSettings = Pick<ThemeSettingsHook,
    | "hideAnimeSpoilers"
    | "hideAnimeSpoilerThumbnails"
    | "hideAnimeSpoilerTitles"
    | "hideAnimeSpoilerDescriptions"
    | "hideAnimeSpoilerSkipNextEpisode">

type EpisodeArgs = {
    mediaId?: number | null
    episodeNumber?: number | null
    watchedProgress?: number | null
    spoilerMode?: "blur" | "replace"
    /** Decided by the caller, instead of by the progress */
    spoilerActive?: boolean
}

type ShownMedia = Record<string, true>

/** Series whose spoilers are always shown; the app only reads the list */
const shownMediaAtom = atomWithStorage<ShownMedia>("sea-anime-spoilers-unhidden-media", {})

function isAhead(settings: SpoilerSettings, { episodeNumber, watchedProgress }: EpisodeArgs): boolean {
    if (!settings.hideAnimeSpoilers || episodeNumber == null) return false
    const allowed = (watchedProgress ?? 0) + (settings.hideAnimeSpoilerSkipNextEpisode ? 1 : 0)
    return episodeNumber > allowed
}

/** What of an episode is hidden */
export function episodeSpoilerState(settings: SpoilerSettings, args: EpisodeArgs, shownMedia: ShownMedia) {
    const { mediaId, spoilerMode = "blur" } = args
    const alwaysShown = !!mediaId && mediaId > 0 && !!shownMedia[String(mediaId)]
    const isSpoiler = !alwaysShown && (args.spoilerActive ?? isAhead(settings, args))
    const hideImage = isSpoiler && settings.hideAnimeSpoilerThumbnails
    const hideTitle = isSpoiler && settings.hideAnimeSpoilerTitles
    return {
        isSpoiler,
        blurImage: hideImage && spoilerMode === "blur",
        replaceImage: hideImage && spoilerMode === "replace",
        blurTitle: hideTitle && spoilerMode === "blur",
        hideFileName: hideTitle,
    }
}

export function useEpisodeSpoilerState(settings: SpoilerSettings, args: EpisodeArgs) {
    return episodeSpoilerState(settings, args, useAtomValue(shownMediaAtom))
}

/** Continue watching shows the next episode only, so it hides nothing when that one may be seen */
export function useContinueWatchingSpoilers(settings: SpoilerSettings): boolean {
    return settings.hideAnimeSpoilers && !settings.hideAnimeSpoilerSkipNextEpisode
}

export function useMissingEpisodeSpoilers(settings: SpoilerSettings): boolean {
    return settings.hideAnimeSpoilers
}

/** A picture of the anime itself in place of the episode's: the wide fanart, then AniList's banner and cover */
export function getSpoilerFreeAnimeImage(
    anime?: Pick<AL_BaseAnime, "bannerImage" | "coverImage"> | null,
    fanart?: string | null,
): string | undefined {
    const cover = anime?.coverImage
    return [fanart, anime?.bannerImage, cover?.extraLarge, cover?.large, cover?.medium].find(Boolean) ?? undefined
}
