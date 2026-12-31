import type { OnlineEpisodeList, OnlineEpisodeSource } from "@/api/types"
import { type LanguagePin, sameLanguage, type Source } from "@/features/onlinestream/logic/onlinestream-languages"

/*
 * A source may answer in two steps: first what there is to play (`partial`), then all of its servers and languages. What
 * plays from the first answer stays as it is when the second one comes.
 */

/**
 * The whole answer to a partial one. The servers known first stay first, so nothing that counts them (the cycler, the
 * menus) moves. Without a second answer the first one stands, as a whole one.
 */
export async function completedSource(partial: OnlineEpisodeSource, ask: () => Promise<OnlineEpisodeSource | undefined>): Promise<OnlineEpisodeSource> {
    const { partial: _, ...own } = partial
    const full = await ask().catch(() => undefined)
    if (!full?.videoSources?.length) return own
    const first = new Set(partial.videoSources?.map(source => source.server))
    const inOrder = <T extends { server: string }>(items: T[]) => [...items.filter(item => first.has(item.server)), ...items.filter(item => !first.has(item.server))]
    return { ...full, partial: undefined, videoSources: inOrder(full.videoSources), servers: full.servers && inOrder(full.servers) }
}

/** The source's list of now in place of a `stale` one. Without it the old one stands, as the list of now */
export async function refreshedList(stale: OnlineEpisodeList, ask: () => Promise<OnlineEpisodeList | undefined>): Promise<OnlineEpisodeList> {
    const { stale: _, ...own } = stale
    const list = await ask().catch(() => undefined)
    return list?.episodes?.length ? list : own
}

/** A `stale` list without the episode the page is after: it would choose another one. A film's one episode has any number */
export function lacksWanted(list: OnlineEpisodeList | undefined, wanted: number | null): boolean {
    if (!list?.stale || wanted === null) return false
    const { episodes = [], media } = list
    return !episodes.some(episode => episode.number === wanted) && !(episodes.length === 1 && media?.episodes === 1)
}

/** What plays from a partial answer, with the choices it was made by */
export type HeldSource = { request: string, server: string | undefined, quality: string | undefined, source: Source, language: string | null }

/** The source that plays on once the whole answer is in; null when there is none or the user chose something else since */
export function sourcePlayingOn(held: HeldSource | null, { request, server, quality, pin, answer }: {
    request: string
    server: string | undefined
    quality: string | undefined
    pin: LanguagePin | null
    answer: OnlineEpisodeSource | undefined
}): Source | null {
    if (!held || held.request !== request) return null
    const { source } = held
    if (server !== held.server && server !== source.server) return null
    if (pin?.source ? pin.source.server !== source.server || pin.source.quality !== source.quality : quality !== held.quality) return null
    const language = pin?.language
    if (language && !source.audioLanguages?.some(code => sameLanguage(code, language))) return null
    // asked for anew it has another address
    const now = answer?.videoSources?.find(other => other.url === source.url)
    if (!now) return null
    // only its subtitles grow, in the order of the whole answer
    const had = source.subtitles ?? []
    const all = now.subtitles ?? []
    if (all.every(sub => had.some(other => other.url === sub.url))) return source
    return { ...source, subtitles: [...all, ...had.filter(sub => !all.some(other => other.url === sub.url))] }
}
