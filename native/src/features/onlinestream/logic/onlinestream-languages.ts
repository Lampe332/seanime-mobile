import type { StreamVideo } from "@/api/types"
import { rememberedCodes } from "@/features/player/logic/player-menu-logic"
import { languageList, rememberLanguage } from "@/features/player/logic/player-logic"
import { playerTrackMemoryAtom } from "@/features/player/logic/player.atoms"
import { trackLanguageName } from "@/features/player/logic/track-names"
import { playerDefaults, playerSettingsAtom } from "@/features/player/logic/video-core.atoms"
import { atom } from "jotai"
import type { StreamLanguages } from "./onlinestream-player.atoms"
import { chooseVideoSource, ofWantedHeight, type VideoSourceExtras } from "./onlinestream-source"

/*
 * The languages of an episode's sources (`audioLanguages`): a provider may give every language as a stream of its own. The
 * player lists them all under "Audio"; which source plays follows from the language. Without the field nothing here applies.
 */

export type Source = StreamVideo & VideoSourceExtras
/** A source of the episode, told apart by what the player shows */
export type SourceName = { server: string, quality: string }
/** A source and the language to hear in it (audioSource) */
type HeardSource = { source: Source, language: string | null }

/** The language of the running episode and the source that gives it */
export type LanguagePin = {
    language: string | null
    source?: SourceName
    /** keep the language once it plays: for this anime, or for all */
    remember?: "anime" | "all"
    /** picked, its source still loads */
    switching?: boolean
    /** what played before, should the new source not load */
    back?: { language: string | null, source: SourceName }
}

const keyOf = (code: string) => (trackLanguageName(code, en => en) || code.trim()).toLowerCase()
/** "de", "ger" and "de-DE" are one language */
export const sameLanguage = (a: string, b: string) => keyOf(a) === keyOf(b)
const speaks = (source: Source, language: string) => !!source.audioLanguages?.some(code => sameLanguage(code, language))

/** Whether a source is the named one; its name may be from before the heights of its stream were known (splitByHeight) */
export const isNamed = (source: Source, { server, quality }: SourceName) => source.server === server && (source.quality === quality || source.listed === quality)

/** Every language of these sources once, in the provider's order */
export function sourceLanguages(sources: Source[]): string[] {
    const codes = sources.flatMap(source => source.audioLanguages ?? [])
    return codes.filter((code, index) => codes.findIndex(other => sameLanguage(other, code)) === index)
}

/** A language an episode can be saved in, and the server to ask for it */
export type DownloadLanguage = { language: string, server: string }

/** The languages a download can ask for: it names a server, so only those with a server of their own (a source in one language) */
export function downloadLanguages(sources: Source[]): DownloadLanguage[] {
    const found: DownloadLanguage[] = []
    for (const source of sources) {
        const [language, ...others] = source.audioLanguages ?? []
        if (!language || others.some(code => !sameLanguage(code, language)) || found.some(other => sameLanguage(other.language, language))) continue
        found.push({ language, server: source.server })
    }
    return found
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

/** The same for each entry of "Quality": of two sources with one height the first plays, unless the other already does */
export function qualityNotes(sources: Source[], running?: Source): Record<string, string> {
    return Object.fromEntries([...sources].reverse().concat(running ?? []).flatMap(source => source.audioLanguages?.length && source.label ? [[source.quality, source.label]] : []))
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
}): HeardSource | null {
    const named = pinned ? sources.filter(source => isNamed(source, pinned)).sort((a, b) => Number(b.quality === pinned.quality) - Number(a.quality === pinned.quality)) : []
    if (named.length) {
        const source = ofWantedHeight(named.find(entry => wishes[0] && speaks(entry, wishes[0])) ?? named[0]!, sources, quality)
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

const nameOf = (source: Source): SourceName => ({ server: source.server, quality: source.quality })

/** What the "Audio" list shows; `ofServer` = the sources behind "Quality" */
export function streamLanguages({ sources, ofServer, heard, server, quality, switching }: {
    sources: Source[]
    ofServer: Source[]
    heard: HeardSource
    server: string | undefined
    quality: string | undefined
    switching: boolean
}): StreamLanguages {
    const stream = sourceLanguages([heard.source])
    return {
        stream,
        others: sourceLanguages(sources).filter(code => !stream.some(own => sameLanguage(own, code))),
        language: heard.language ?? undefined,
        switching,
        notes: languageNotes(sources, heard.source, server, quality),
        qualityNotes: qualityNotes(ofServer, heard.source),
    }
}

/**
 * A language picked in the "Audio" list, with the anime's page and without it: what is held from now on; `load` = another
 * source takes over. null = no source has it.
 */
export function pickedLanguage({ sources, heard, pin, server, quality, language, inStream }: {
    sources: Source[]
    heard: HeardSource
    pin: LanguagePin | null
    server: string | undefined
    quality: string | undefined
    language: string
    inStream: boolean
}): { pin: LanguagePin, load: boolean } | null {
    const running = nameOf(heard.source)
    if (inStream && !pin?.switching) return { pin: { language, source: running }, load: false }
    // still loading, and its source has this language too: the track is chosen when it is there
    if (speaks(heard.source, language)) return { pin: { ...pin, language, source: running, remember: "all" }, load: false }
    const target = audioSource(sources, { server, quality, wishes: [language] })
    if (!target?.language || !sameLanguage(target.language, language)) return null
    // a second tap while the first still loads: the way back stays the stream before
    const back = pin?.back ?? { language: heard.language, source: running }
    const source = nameOf(target.source)
    const isBack = back.source.server === source.server && back.source.quality === source.quality
    return { pin: { language, source, remember: "all", switching: true, back: isBack ? undefined : back }, load: true }
}

/** A quality picked in the player: that source, in the language heard where it has it */
export function pickedQuality({ ofServer, heard, server, quality }: { ofServer: Source[], heard: HeardSource, server: string | undefined, quality: string }): LanguagePin {
    const source = { server: heard.source.server, quality }
    const next = audioSource(ofServer, { server, quality, pinned: source, wishes: heard.language ? [heard.language] : [] })
    return { language: next?.language ?? null, source, remember: next?.language !== heard.language ? "anime" : undefined }
}

/**
 * The languages the user chose, the anime's own first. The factory setting prefers Japanese and says nothing about a
 * dub: it only counts once a language was picked in the player (`chosen`) or when it is another one than the factory's.
 */
export function ownAudioWishes(ofAnime: string | undefined, preferred: string, chosen: boolean | undefined): string[] {
    const own = chosen || preferred !== playerDefaults.preferredAudioLanguage ? languageList(preferred) : []
    return [...(ofAnime ? [ofAnime] : []), ...own].filter((code, index, all) => all.findIndex(other => sameLanguage(other, code)) === index)
}

/** The languages chosen for all anime, as one text: the page draws again only when it changes */
export const ownAudioLanguagesAtom = atom(get => {
    const settings = get(playerSettingsAtom)
    return ownAudioWishes(undefined, settings.preferredAudioLanguage, settings.preferredAudioChosen).join(",")
})

/** A language that plays now is kept for this anime, one picked in the player also for all the others (as an audio track is) */
export const rememberAudioLanguageAtom = atom(null, (get, set, { mediaId, language, everywhere }: { mediaId: number, language: string, everywhere: boolean }) => {
    set(playerTrackMemoryAtom, rememberLanguage(get(playerTrackMemoryAtom), mediaId, "audio", language.toLowerCase()))
    const codes = everywhere ? rememberedCodes({ id: 0, type: "audio", lang: language, title: "" }) : null
    if (codes) set(playerSettingsAtom, { ...get(playerSettingsAtom), preferredAudioLanguage: codes, preferredAudioChosen: true })
})
