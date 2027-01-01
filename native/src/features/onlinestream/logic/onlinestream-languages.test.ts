import { playerTrackMemoryAtom } from "@/features/player/logic/player.atoms"
import { playerDefaults, playerSettingsAtom } from "@/features/player/logic/video-core.atoms"
import { createStore } from "jotai"
import { describe, expect, it } from "vitest"
import { splitByHeight } from "./onlinestream-source"
import { audioSource, downloadLanguages, languageNotes, ownAudioLanguagesAtom, ownAudioWishes, qualityNotes, rememberAudioLanguageAtom, sameLanguage, sourceLanguages } from "./onlinestream-languages"

const source = (quality: string, audioLanguages?: string[], server = "One") =>
    ({ server, quality, url: `https://x.example/${quality}.m3u8`, type: "m3u8", audioLanguages }) as unknown as Parameters<typeof sourceLanguages>[0][number]
const dub = [source("German", ["de"]), source("Several", ["ja", "en", "ko"]), source("English", ["en"]), source("Japanese", ["ja"]), source("Spanish", ["es"], "Two")]
const pick = (wishes: string[], more: { quality?: string, pinned?: { server: string, quality: string } } = {}, sources = dub) => {
    const choice = audioSource(sources, { server: "One", quality: undefined, wishes, ...more })
    return choice && [choice.source.quality, choice.language]
}
const factory = playerDefaults.preferredAudioLanguage

describe("the languages of an episode's sources", () => {
    it("keeps the pinned source and plays the stored height of it once its real ones are known", () => {
        const split = splitByHeight([source("1080p", ["de"]), source("Several", ["ja", "en"])], url => url.includes("1080p") ? [1080, 720, 480] : undefined)
        const pinned = { server: "One", quality: "1080p" }
        expect(pick(["de"], { pinned, quality: "480p" }, split)).toEqual(["480p", "de"])
        expect(pick(["de"], { pinned }, split)).toEqual(["1080p", "de"])
        expect(pick(["de"], { pinned: { server: "One", quality: "720p" }, quality: "720p" }, split)).toEqual(["720p", "de"])
        expect(pick(["de"], { quality: "480p" }, split)).toEqual(["480p", "de"])
    })

    it("lists each language once, whatever code names it", () => {
        expect(sourceLanguages(dub)).toEqual(["de", "ja", "en", "ko", "es"])
        expect(sourceLanguages([source("a", ["ger"]), source("b", ["de-DE"]), source("c")])).toEqual(["ger"])
        expect(sourceLanguages([source("a")])).toEqual([])
        expect(sameLanguage("jpn", "ja")).toBe(true)
        expect(sameLanguage("en", "de")).toBe(false)
    })

    it("starts with the provider's first source in its language when nothing was chosen", () => {
        expect(pick(ownAudioWishes(undefined, factory, undefined))).toEqual(["German", "de"])
        expect(pick([], {}, [dub[1]!, dub[0]!])).toEqual(["Several", "ja"])
        expect(pick([], { quality: "Japanese" })).toEqual(["German", "de"])
        expect(pick([], {}, [])).toBeNull()
    })

    it("finds the chosen language in whichever source has it, on another server too", () => {
        expect(pick(["ko"])).toEqual(["Several", "ko"])
        expect(pick(["es"])).toEqual(["Spanish", "es"])
        expect(pick(["fr", "ger"])).toEqual(["German", "ger"])
        expect(pick(["fr"])).toEqual(["German", "de"])
        expect(pick(["en"], { quality: "English" })).toEqual(["English", "en"])
    })

    it("tells where each language comes from: the running source first, else the one a tap plays", () => {
        const labelled = dub.map(entry => ({ ...entry, label: `${entry.quality} · 1080p` }))
        expect(languageNotes(labelled, labelled[1]!, "One", undefined)).toEqual({
            ja: "Several · 1080p", en: "Several · 1080p", ko: "Several · 1080p", de: "German · 1080p", es: "Spanish · 1080p",
        })
        expect(languageNotes(labelled, labelled[0]!, "One", undefined).de).toBe("German · 1080p")
        expect(languageNotes(dub, dub[0]!, "One", undefined)).toEqual({})
        // a provider that names no languages keeps its plain list
        expect(qualityNotes([{ ...source("1080p"), label: "Fast" }, labelled[0]!])).toEqual({ German: "German · 1080p" })
        // two sources with one height: the first one plays, and its name stands there, unless the other already plays
        const two = ["A", "B"].map(name => ({ ...dub[0]!, quality: "720p", label: `${name} · 720p`, url: `https://cdn.example/${name}` }))
        expect(qualityNotes(two)).toEqual({ "720p": "A · 720p" })
        expect(qualityNotes(two, two[1])).toEqual({ "720p": "B · 720p" })
    })

    it("stays with the pinned source", () => {
        const pinned = { server: "One", quality: "Several" }
        expect(pick(["en"], { pinned })).toEqual(["Several", "en"])
        expect(pick(["es"], { pinned })).toEqual(["Several", "ja"])
        expect(pick(["ja"], { pinned: { server: "One", quality: "gone" } })![1]).toBe("ja")
    })

    it("tells the user's own language from the factory setting", () => {
        expect(ownAudioWishes(undefined, factory, undefined)).toEqual([])
        expect(ownAudioWishes(undefined, factory, true)[0]).toBe("jpn")
        expect(ownAudioWishes("de", factory, undefined)).toEqual(["de"])
        expect(ownAudioWishes("en", "ger,de", undefined)).toEqual(["en", "ger"])
    })

    it("keeps a picked language for the next episode and the other anime", () => {
        const store = createStore()
        store.set(rememberAudioLanguageAtom, { mediaId: 7, language: "es", everywhere: false })
        expect(store.get(playerTrackMemoryAtom)["7"]?.audio).toBe("es")
        expect(store.get(ownAudioLanguagesAtom)).toBe("")
        store.set(rememberAudioLanguageAtom, { mediaId: 7, language: "ja", everywhere: true })
        expect(store.get(playerSettingsAtom).preferredAudioChosen).toBe(true)
        const own = store.get(ownAudioLanguagesAtom).split(",")
        expect(pick(ownAudioWishes(undefined, own.join(","), true))![1]).toBe(own[0])
        expect(sameLanguage(own[0]!, "ja")).toBe(true)
    })
})

describe("the languages of a download", () => {
    it("are those with a server of their own, each once in the provider's order", () => {
        const named = (server: string, ...audioLanguages: string[]) => ({ server, url: `https://cdn.example/${server}`, type: "m3u8" as const, quality: "1080p", audioLanguages })
        expect(downloadLanguages([named("Several", "ja", "en"), named("German", "de"), named("English", "en", "eng"), named("German 2", "ger")]))
            .toEqual([{ language: "de", server: "German" }, { language: "en", server: "English" }])
        expect(downloadLanguages([{ server: "One", url: "https://cdn.example/a", type: "mp4", quality: "720p" }])).toEqual([])
    })
})
