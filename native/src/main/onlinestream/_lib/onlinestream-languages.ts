import type { Onlinestream_VideoSource } from "@/api/generated/types"
import { rememberedCodes } from "@/main/_features/player/player-menu-logic"
import { languageList, rememberLanguage } from "@/main/_features/player/player-logic"
import { player_trackMemoryAtom } from "@/main/_features/player/player.atoms"
import { trackLanguageName } from "@/main/_features/player/track-names"
import { vc_initialSettings, vc_settings } from "@/main/_features/video-core/video-core.atoms"
import { atom } from "jotai"
import { chooseVideoSource, type VideoSourceExtras } from "./onlinestream-source"

/*
 * The languages of an episode's sources (`audioLanguages`): a provider may give every language as a stream of its own. The
 * player lists them all under "Audio"; which source plays follows from the language. Without the field nothing here applies.
 */

type Source = Onlinestream_VideoSource & VideoSourceExtras
/** A source of the episode, told apart by what the player shows */
export type SourceName = { server: string, quality: string }

const keyOf = (code: string) => (trackLanguageName(code, en => en) || code.trim()).toLowerCase()
/** "de", "ger" and "de-DE" are one language */
export const sameLanguage = (a: string, b: string) => keyOf(a) === keyOf(b)
const speaks = (source: Source, language: string) => !!source.audioLanguages?.some(code => sameLanguage(code, language))

/** Every language of these sources once, in the provider's order */
export function sourceLanguages(sources: Source[]): string[] {
    const codes = sources.flatMap(source => source.audioLanguages ?? [])
    return codes.filter((code, index) => codes.findIndex(other => sameLanguage(other, code)) === index)
}

/**
 * The provider's words on each language's source (`label`: "AniWorld · 1080p"), by the codes of sourceLanguages: of the
 * running source where it has the language, else of the one a tap on it would play.
 */
export function languageNotes(sources: Source[], running: Source, server: string | undefined, quality: string | undefined): Record<string, string> {
    return Object.fromEntries(sourceLanguages([running, ...sources]).flatMap(language => {
        const source = speaks(running, language) ? running : audioSource(sources, { server, quality, wishes: [language] })?.source
        return source?.label ? [[language, source.label]] : []
    }))
}

/** The same for each entry of "Quality" */
export function qualityNotes(sources: Source[]): Record<string, string> {
    return Object.fromEntries(sources.flatMap(source => source.audioLanguages?.length && source.label ? [[source.quality, source.label]] : []))
}

/**
 * The source to play and the language to hear in it: the pinned source; else the first wish some source has (the current
 * server first, the stored quality among those with the language); else the provider's first source in its first language.
 */
export function audioSource(sources: Source[], { server, quality, pinned, wishes }: {
    server: string | undefined
    quality: string | undefined
    pinned?: SourceName
    wishes: string[]
}): { source: Source, language: string | null } | null {
    const named = pinned ? sources.filter(source => source.server === pinned.server && source.quality === pinned.quality) : []
    if (named.length) {
        const source = named.find(entry => wishes[0] && speaks(entry, wishes[0])) ?? named[0]!
        return { source, language: wishes[0] && speaks(source, wishes[0]) ? wishes[0] : source.audioLanguages?.[0] ?? null }
    }
    for (const language of wishes) {
        const source = chooseVideoSource(sources.filter(entry => speaks(entry, language)), server, quality)
        if (source) return { source, language }
    }
    const first = sources.find(source => source.server === server) ?? sources[0]
    if (!first) return null
    const language = first.audioLanguages?.[0] ?? null
    const candidates = sources.filter(source => source.server === first.server && (!language || speaks(source, language)))
    return { source: chooseVideoSource(candidates, first.server, quality) ?? first, language }
}

/**
 * The languages the user chose, the anime's own first. The factory setting prefers Japanese and says nothing about a
 * dub: it only counts once a language was picked in the player (`chosen`) or when it is another one than the factory's.
 */
export function ownAudioWishes(ofAnime: string | undefined, preferred: string, chosen: boolean | undefined): string[] {
    const own = chosen || preferred !== vc_initialSettings.preferredAudioLanguage ? languageList(preferred) : []
    return [...(ofAnime ? [ofAnime] : []), ...own].filter((code, index, all) => all.findIndex(other => sameLanguage(other, code)) === index)
}

/** The languages chosen for all anime, as one text: the page draws again only when it changes */
export const ownAudioLanguagesAtom = atom(get => {
    const settings = get(vc_settings)
    return ownAudioWishes(undefined, settings.preferredAudioLanguage, settings.preferredAudioChosen).join(",")
})

/** A language that plays now is kept for this anime, one picked in the player also for all the others (as an audio track is) */
export const rememberAudioLanguageAtom = atom(null, (get, set, { mediaId, language, everywhere }: { mediaId: number, language: string, everywhere: boolean }) => {
    set(player_trackMemoryAtom, rememberLanguage(get(player_trackMemoryAtom), mediaId, "audio", language.toLowerCase()))
    const codes = everywhere ? rememberedCodes({ id: 0, type: "audio", lang: language, title: "" }) : null
    if (codes) set(vc_settings, { ...get(vc_settings), preferredAudioLanguage: codes, preferredAudioChosen: true })
})
