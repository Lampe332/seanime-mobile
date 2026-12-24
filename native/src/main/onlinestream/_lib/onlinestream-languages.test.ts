import { player_trackMemoryAtom } from "@/main/_features/player/player.atoms"
import { vc_initialSettings, vc_settings } from "@/main/_features/video-core/video-core.atoms"
import { createStore } from "jotai"
import { describe, expect, it } from "vitest"
import { audioSource, ownAudioLanguagesAtom, ownAudioWishes, rememberAudioLanguageAtom, sameLanguage, sourceLanguages } from "./onlinestream-languages"

const source = (quality: string, audioLanguages?: string[], server = "One") =>
    ({ server, quality, url: `https://x.example/${quality}.m3u8`, type: "m3u8", audioLanguages }) as unknown as Parameters<typeof sourceLanguages>[0][number]
const dub = [source("German", ["de"]), source("Several", ["ja", "en", "ko"]), source("English", ["en"]), source("Japanese", ["ja"]), source("Spanish", ["es"], "Two")]
const pick = (wishes: string[], more: { quality?: string, pinned?: { server: string, quality: string } } = {}, sources = dub) => {
    const choice = audioSource(sources, { server: "One", quality: undefined, wishes, ...more })
    return choice && [choice.source.quality, choice.language]
}
const factory = vc_initialSettings.preferredAudioLanguage

describe("the languages of an episode's sources", () => {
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
        expect(store.get(player_trackMemoryAtom)["7"]?.audio).toBe("es")
        expect(store.get(ownAudioLanguagesAtom)).toBe("")
        store.set(rememberAudioLanguageAtom, { mediaId: 7, language: "ja", everywhere: true })
        expect(store.get(vc_settings).preferredAudioChosen).toBe(true)
        const own = store.get(ownAudioLanguagesAtom).split(",")
        expect(pick(ownAudioWishes(undefined, own.join(","), true))![1]).toBe(own[0])
        expect(sameLanguage(own[0]!, "ja")).toBe(true)
    })
})
