import type { OnlineEpisode, OnlineEpisodeList, OnlineEpisodeSource } from "@/api/types"
import { isNamed, type LanguagePin, sameLanguage, type Source } from "@/features/onlinestream/logic/onlinestream-languages"
import { ofWantedHeight } from "@/features/onlinestream/logic/onlinestream-source"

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

/** What a row of the list shows is the same: the list of now mostly brings only `metadata`, which a plugin's menu gets */
export function sameEpisodeProps<P extends { episode: OnlineEpisode, onMenu?: unknown }>(previous: P, next: P): boolean {
    const a = previous.episode
    const b = next.episode
    const alike = !next.onMenu && a.number === b.number && a.title === b.title && a.image === b.image && !!a.isFiller === !!b.isFiller
    return (Object.keys(next) as (keyof P)[]).every(name => Object.is(previous[name], next[name]) || (name === "episode" && alike))
}

/** A server that plays the episode of `request` in place of the chosen one, which its answer did not have */
export type StandIn = { request: string, chosen: string, server: string }

/** The server for the episode: one the answer lacks gives way to the first, and the next episode takes the chosen one again */
export function serverFor(standIn: StandIn | null, { request, preferred, server, servers }: {
    request: string
    /** the one the user picked last */
    preferred: string | undefined
    server: string | undefined
    servers: readonly string[]
}): { server: string | undefined, standIn: StandIn | null } {
    if (standIn && standIn.request !== request) return { server: standIn.server === server && preferred !== server ? standIn.chosen : server, standIn: null }
    const first = servers[0]
    if (!first || (server && servers.includes(server))) return { server, standIn }
    return { server: first, standIn: server ? { request, chosen: server, server: first } : null }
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
    let { source } = held
    if (server !== held.server && server !== source.server) return null
    if (pin?.source ? !isNamed(source, pin.source) : quality !== held.quality) return null
    const language = pin?.language
    if (language && !source.audioLanguages?.some(code => sameLanguage(code, language))) return null
    // asked for anew it has another address
    const entries: Source[] = answer?.videoSources ?? []
    const first = entries.find(other => other.url === held.source.url)
    if (!first) return null
    // the heights of its stream may have become known since: only its name changes, for the player's list
    const now = ofWantedHeight(first, entries, quality)
    if (now.listed !== undefined && now.quality !== source.quality) source = { ...source, quality: now.quality, label: now.label, listed: now.listed }
    // only its subtitles grow, in the order of the whole answer
    const had = source.subtitles ?? []
    const all = now.subtitles ?? []
    if (all.every(sub => had.some(other => other.url === sub.url))) return source
    return { ...source, subtitles: [...all, ...had.filter(sub => !all.some(other => other.url === sub.url))] }
}
