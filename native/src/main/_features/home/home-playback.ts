import type { Anime_Episode } from "@/api/generated/types"

export function resumeHomeEpisode(episode: Anime_Episode, setPlayNext: (id: number, ready: () => void) => void, push: (url: string) => void, linkTemplate?: string,
    playSaved?: (mediaId: number, episode: number) => boolean) {
    const id = episode.baseAnime?.id
    if (!id || episode.isInvalid) return
    // saved on the device: that file plays, no page and no stream (android-downloads/_lib/offline-start.ts)
    if (episode.episodeNumber && playSaved?.(id, episode.episodeNumber)) return
    // The card's episode wins over any episode selected earlier in this session.
    const episodeParam = episode.episodeNumber ? `&episode=${episode.episodeNumber}` : ""
    const target = linkTemplate ? linkTemplate.replace("{id}", String(id)) : `/entry?id=${id}${episodeParam}`
    // The play-next request makes the entry page start playback at the continuity position.
    setPlayNext(id, () => push(target))
}
