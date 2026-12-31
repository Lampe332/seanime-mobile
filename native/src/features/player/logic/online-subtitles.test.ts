import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { createOnlineSubtitles, type LoadedSubtitle, type SubtitleFile } from "./online-subtitles"
import { languageList, pickTrack, type PlayerTrack } from "./player-logic"
import { beginTrackLoad, createTrackLoadGuard, trackLoadCurrent } from "./track-load"

const file = (label: string, more: Partial<SubtitleFile> = {}): SubtitleFile => ({ src: `https://subs.example/${label}.vtt`, label, language: label, default: false, ...more })
const SOURCE = [file("Arabic"), file("English", { default: true }), file("French"), file("German"), file("Spanish")]
const embedded = (id: number, lang: string) => ({ id, type: "sub", lang, title: "", isExternal: false })

/** mpv with one file open; `broken` addresses never become a track */
function player({ files = SOURCE, preferred = "", remembered, blacklist = "", inside = [], broken = [] }: {
    files?: SubtitleFile[], preferred?: string, remembered?: string, blacklist?: string, inside?: ReturnType<typeof embedded>[], broken?: string[]
} = {}) {
    const guard = createTrackLoadGuard()
    const s = {
        log: [] as string[], files, chosen: false, playing: "one", preferred, sub: undefined as number | null | undefined,
        tracks: [] as PlayerTrack[], loaded: [] as LoadedSubtitle[], onAdd: (_label: string) => {},
        mpv: [{ id: 1, type: "video", isExternal: false }, { id: 1, type: "audio", lang: "ja", isExternal: false }, ...inside] as
            { id: number, type: string, lang?: string, title?: string, isExternal: boolean }[],
    }
    const run = beginTrackLoad(guard, "one")
    const subtitles = createOnlineSubtitles({
        view: {
            addSubtitle: async (src, flag, title, lang) => {
                s.log.push(`${flag} ${title}`)
                if (!broken.includes(title)) s.mpv = [...s.mpv, { id: s.mpv.filter(track => track.type === "sub").length + 1, type: "sub", lang, title, isExternal: true }]
                s.onAdd(title)
            },
            getTrackList: async () => s.mpv,
        },
        alive: () => trackLoadCurrent(guard, run, s.playing),
        files: () => s.files,
        pick: list => pickTrack(list, "sub", remembered, languageList(s.preferred), languageList(blacklist)),
        chosen: () => s.chosen,
        listed: async () => { s.log.push("audio") },
        show: (tracks, loaded) => { s.tracks = tracks; s.loaded = loaded },
        select: async id => { s.sub = id; s.log.push(`show ${s.tracks.find(track => track.type === "sub" && track.id === id)?.lang ?? id}`) },
        ready: () => { s.log.push("ready") },
        wait: async () => {},
    })
    return { s, subtitles, subs: () => s.tracks.filter(track => track.type === "sub").map(track => track.lang) }
}

describe("subtitle files of an online stream", () => {
    it("sets sound and the wanted subtitle before the other files, listed in the order of the source", async () => {
        const { s, subtitles, subs } = player({ preferred: "de,ger,deu,german" })
        await subtitles.start()
        expect(s.log).toEqual(["audio", "select German", "show German", "ready", "auto Arabic", "auto English", "auto French", "auto Spanish"])
        expect(subs()).toEqual(["Arabic", "English", "French", "German", "Spanish"])
        // the translation finds a file by its place among the added ones
        expect(s.loaded.map(({ label }) => label)).toEqual(["German", "Arabic", "English", "French", "Spanish"])
    })

    it("takes the remembered language before the preferred one, and the source's default without either", async () => {
        const remembered = player({ preferred: "german", remembered: "French" })
        await remembered.subtitles.start()
        expect(remembered.s.log[1]).toBe("select French")
        const none = player()
        await none.subtitles.start()
        expect(none.s.log[1]).toBe("select English")
    })

    it("waits for no file when subtitles are off or the video brings its own", async () => {
        const off = player({ remembered: "off" })
        await off.subtitles.start()
        expect(off.s.log.slice(0, 3)).toEqual(["audio", "show -1", "ready"])
        const own = player({ inside: [embedded(1, "en"), embedded(2, "de")], preferred: "de" })
        await own.subtitles.start()
        expect(own.s.log.slice(0, 3)).toEqual(["audio", "show de", "ready"])
        expect(own.s.sub).toBe(2)
        // no wish met: the first embedded one, as before
        const plain = player({ inside: [embedded(1, "it")] })
        await plain.subtitles.start()
        expect(plain.s.sub).toBe(1)
        expect(plain.subs()).toEqual(["it", "Arabic", "English", "French", "German", "Spanish"])
    })

    it("goes on to the next choice when the wanted file does not load, and asks for it once", async () => {
        const { s, subtitles } = player({ preferred: "german,french", broken: ["German"] })
        await subtitles.start()
        await subtitles.more()
        expect(s.log.slice(0, 5)).toEqual(["audio", "select German", "select French", "show French", "ready"])
        expect(s.log.filter(line => line.endsWith("German"))).toHaveLength(1)
    })

    it("leaves what the viewer picked, during the first file and during the rest", async () => {
        const early = player({ preferred: "german" })
        early.s.onAdd = () => { early.s.chosen = true }
        await early.subtitles.start()
        expect(early.s.log.some(line => line.startsWith("show"))).toBe(false)
        expect(early.subs()).toHaveLength(5)
        const late = player({ files: SOURCE.slice(0, 3), preferred: "german" })
        await late.subtitles.start()
        late.s.chosen = true
        late.s.files = SOURCE
        await late.subtitles.more()
        expect(late.s.log.filter(line => line.startsWith("show"))).toEqual(["show English"])
        expect(late.s.log.slice(-2)).toEqual(["auto German", "auto Spanish"])
    })

    it("stops with the episode", async () => {
        const { s, subtitles } = player({ preferred: "german" })
        s.onAdd = label => { if (label === "Arabic") s.playing = "two" }
        await subtitles.start()
        await subtitles.more()
        expect(s.log.at(-1)).toBe("auto Arabic")
        expect(s.tracks.filter(track => track.type === "sub")).toHaveLength(1)
        const first = player({ preferred: "german" })
        first.s.onAdd = () => { first.s.playing = "two" }
        await first.subtitles.start()
        expect(first.s.log).toEqual(["audio", "select German"])
    })
})

describe("files that come while the episode plays", () => {
    it("adds only the new ones and keeps the subtitle; the list has the source's order", async () => {
        const { s, subtitles, subs } = player({ files: [SOURCE[1], SOURCE[3]], preferred: "german" })
        await subtitles.start()
        const before = s.log.length
        s.files = SOURCE.map(sub => ({ ...sub }))
        await subtitles.more()
        expect(s.log.slice(before)).toEqual(["auto Arabic", "auto French", "auto Spanish"])
        expect(subs()).toEqual(["Arabic", "English", "French", "German", "Spanish"])
        await subtitles.more()
        expect(s.log).toHaveLength(before + 3)
    })

    it("shows the wanted language once it comes, before the other new files", async () => {
        const { s, subtitles } = player({ files: [SOURCE[1]], preferred: "german" })
        await subtitles.start()
        s.files = SOURCE
        await subtitles.more()
        expect(s.log).toEqual(["audio", "select English", "show English", "ready", "select German", "show German", "auto Arabic", "auto French", "auto Spanish"])
    })

    it("keeps the fallback when no wish is met, and starts one where there was no subtitle", async () => {
        const kept = player({ files: [SOURCE[2]] })
        await kept.subtitles.start()
        kept.s.files = SOURCE
        await kept.subtitles.more()
        expect(kept.s.log.filter(line => line.startsWith("show"))).toEqual(["show French"])
        const empty = player({ files: [] })
        await empty.subtitles.start()
        expect(empty.s.log).toEqual(["audio", "show null", "ready"])
        empty.s.files = SOURCE
        await empty.subtitles.more()
        expect(empty.s.log.slice(3, 5)).toEqual(["select English", "show English"])
    })

    it("takes them in while the first ones are still loading", async () => {
        const { s, subtitles } = player({ files: SOURCE.slice(0, 2), preferred: "german" })
        s.onAdd = label => { if (label === "Arabic") { s.files = SOURCE; void subtitles.more() } }
        await subtitles.start()
        expect(s.log.slice(4)).toEqual(["auto Arabic", "select German", "show German", "auto French", "auto Spanish"])
    })
})

it("the player hands new files to the running load, for online streams only", () => {
    const hook = readFileSync(join(__dirname, "use-player-tracks.ts"), "utf8")
    expect(hook).toContain("const streamed = !!online && !offlineFiles")
    expect(hook).toContain("React.useEffect(() => { void onlineSubtitles.current?.more() }, [subtitleFiles])")
    // a translation waits for all files, one of them may be in the target language already
    expect(hook).toContain("tracksReady: tracksReady && (!streamed || filesReady)")
})
