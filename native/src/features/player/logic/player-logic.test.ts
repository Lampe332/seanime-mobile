import { describe, expect, it } from "vitest"
import {
    activeSkipSegment,
    pictureFitProperties,
    aniSkipSegments,
    introDbSegmentsOf,
    mergeSkipSegments,
    AUTO_NEXT_SECONDS,
    BOOST_RATE,
    canEnterPip,
    canHold,
    classifyTap,
    seekSettling,
    countdownTick,
    doubleTapSeekSeconds,
    heldRate,
    seekBase,
    SEEK_SETTLE_MS,
    SEEK_STREAK_MS,
    seekStep,
    endAction,
    adjacentEpisodes,
    episodesAround,
    runningQuality,
    endedEarly,
    strayedToEnd,
    seekOver,
    formatTime,
    isPlayingState,
    languageList,
    mkvNumberToMpvId,
    mpvHeaderOptions,
    mpvIdToMkvNumber,
    mpvTrackValue,
    ofOpenEpisode,
    pickTrack,
    pipAspectRatio,
    playedPosition,
    remoteEpisode,
    type PlayerTrack,
    readTrackList,
    rememberLanguage,
    rememberTrack,
    sessionQueue,
    SCRUB_IDLE,
    scrubCancel,
    scrubDown,
    scrubMove,
    scrubUp,
    playAfterBarSeek,
    shouldSendCompleted,
    TRACK_LIST_READS,
    playsFromStart,
    stillEnded,
    sleepTimerChoice,
    sleepTimerFrom,
    sleepTimerRemainingMs,
    playerEpisodeTitle, stepPlays,
    holdHostWhilePlaying,
    holdsHostNow,
    sourceMpvOptionValues,
    streamOpenOptions,
    MPV_SOURCE_OPTIONS,
    sourceAudioFiles,
    sourceMpvOptions,
} from "./player-logic"
import { holdHost, isHostProvider, releaseHost } from "@/aniyomi"
import { colourProperties, subtitleLookProperties } from "./player-menu-logic"
import { playerDefaults } from "@/features/player/logic/video-core.atoms"

describe("time bar", () => {
    it("does not scrub before 10 px sideways", () => {
        let s = scrubDown(100, 20)
        s = scrubMove(s, 109, 21, 400)
        expect(s.phase).toBe("pending")
        s = scrubMove(s, 110, 21, 400)
        expect(s).toEqual({ phase: "scrubbing", ratio: 110 / 400 })
    })

    it("a vertical swipe on the bar releases it and never seeks", () => {
        let s = scrubDown(100, 50)
        s = scrubMove(s, 103, 20, 400)
        expect(s).toEqual(SCRUB_IDLE)
        expect(scrubUp(s, 103, 400, 1440)).toBeNull()
    })

    it("cancel (Android Home/Back gesture) never jumps, even while scrubbing", () => {
        let s = scrubDown(10, 0)
        s = scrubMove(s, 300, 0, 400)
        expect(s.phase).toBe("scrubbing")
        expect(scrubCancel()).toEqual({ state: SCRUB_IDLE, seekTo: null })
    })

    it("lifting after a scrub seeks to the target, a tap jumps to where it landed", () => {
        let s = scrubDown(0, 0)
        s = scrubMove(s, 200, 0, 400)
        expect(scrubUp(s, 200, 400, 1000)).toBe(500)
        expect(scrubUp(scrubDown(100, 0), 100, 400, 1000)).toBe(250)
    })

    it("clamps the target into the video", () => {
        let s = scrubDown(0, 0)
        s = scrubMove(s, 900, 0, 400)
        expect(scrubUp(s, 900, 400, 1000)).toBe(1000)
    })

    it("a tap in the box jumps to where the finger went down, even when the lift reports x 0", () => {
        // A tap in the middle of the box's bar went to 0:01
        expect(scrubUp(scrubDown(200, 10), 0, 400, 1440)).toBe(720)
        // a bar not measured yet never jumps to the start
        expect(scrubUp(scrubDown(200, 10), 200, 0, 1440)).toBeNull()
    })

    it("a seek from the bar keeps a playing video playing, a paused one paused", () => {
        expect(playAfterBarSeek(true, 720)).toBe(true)
        expect(playAfterBarSeek(false, 720)).toBe(false)
        // no seek (vertical swipe, cancel): nothing changes
        expect(playAfterBarSeek(true, null)).toBe(false)
    })
})

describe("long press = 2x", () => {
    it("only starts while the video plays", () => {
        expect(canHold(false)).toBe(true)
        expect(canHold(true)).toBe(false)
    })

    it("holding plays 2x, letting go returns to the rate chosen before", () => {
        for (const chosen of [1, 0.75, 1.5, 2.5]) {
            let holding = false
            expect(heldRate(holding, chosen)).toBe(chosen)
            holding = canHold(false)
            expect(heldRate(holding, chosen)).toBe(BOOST_RATE)
            holding = false
            expect(heldRate(holding, chosen)).toBe(chosen)
        }
        expect(BOOST_RATE).toBe(2)
    })

    it("a paused video keeps its rate under a held finger", () => {
        expect(heldRate(canHold(true), 1.25)).toBe(1.25)
    })
})

describe("double tap", () => {
    it("two taps on the same side within 280 ms seek −5 / +10", () => {
        const first = classifyTap(null, 1000, "left")
        expect(first.double).toBe(false)
        const second = classifyTap(first.memory, 1200, "left")
        expect(second.double).toBe(true)
        expect(second.memory).toEqual({ time: 1200, side: "left", streak: true })
        expect(doubleTapSeekSeconds("left")).toBe(-5)
        expect(doubleTapSeekSeconds("right")).toBe(10)
    })

    it("double taps and centre buttons use the chosen seek steps, unknown values fall back to −5 / +10", () => {
        expect(doubleTapSeekSeconds("left", 15, 30)).toBe(-15)
        expect(doubleTapSeekSeconds("right", 15, 30)).toBe(30)
        expect(doubleTapSeekSeconds("left", 7, 0)).toBe(-5)
        expect(doubleTapSeekSeconds("right", 7, 0)).toBe(10)
        expect(seekStep(30, 10)).toBe(30)
        expect(seekStep("15", 10)).toBe(10)
    })

    it("too slow or the other side is not a double tap", () => {
        const first = classifyTap(null, 0, "right")
        expect(classifyTap(first.memory, 280, "right").double).toBe(false)
        expect(classifyTap(first.memory, 100, "left").double).toBe(false)
    })

    it("fast further taps on the same side keep seeking, a pause or the other side ends the streak", () => {
        let tap = classifyTap(null, 0, "right")
        tap = classifyTap(tap.memory, 200, "right")
        expect(tap.double).toBe(true)
        // 3rd and 4th tap: each seeks again, measured from the tap before
        tap = classifyTap(tap.memory, 600, "right")
        expect(tap.double).toBe(true)
        tap = classifyTap(tap.memory, 1050, "right")
        expect(tap.double).toBe(true)
        // the other side starts fresh: a single tap there
        const other = classifyTap(tap.memory, 1200, "left")
        expect(other.double).toBe(false)
        expect(other.memory?.streak).toBe(false)
        // a pause of SEEK_STREAK_MS ends the streak: the next tap is a single tap again
        const late = classifyTap(tap.memory, 1050 + SEEK_STREAK_MS, "right")
        expect(late.double).toBe(false)
        expect(late.memory?.streak).toBe(false)
    })

    it("counts the gap between the touches themselves, not when JS handled them", () => {
        // touch timestamps 150 ms apart are a double tap, even when JS saw both at the same moment after a stall
        const first = classifyTap(null, 50_000, "left")
        expect(classifyTap(first.memory, 50_150, "left").double).toBe(true)
        // a clock going back (other time base) is never a double tap
        expect(classifyTap(first.memory, 49_900, "left").double).toBe(false)
    })

    it("a second relative seek starts at the first one's target until mpv reports the new position", () => {
        expect(seekBase(100, null, 5000)).toBe(100)
        expect(seekBase(100, { time: 110, at: 5000 }, 5200)).toBe(110)
        expect(seekBase(100, { time: 110, at: 5000 }, 5000 + SEEK_SETTLE_MS)).toBe(100)
        expect(seekBase(100, { time: 110, at: 5000 }, 4000)).toBe(100)
    })

    it("does not draw the old time while a seek settles", () => {
        expect(seekSettling(null, 100, 5000)).toBe(false)
        expect(seekSettling({ time: 190, at: 5000 }, 100.4, 5200)).toBe(true)
        expect(seekSettling({ time: 190, at: 5000 }, 190.3, 5200)).toBe(false)
        expect(seekSettling({ time: 190, at: 5000 }, 100.4, 5000 + SEEK_SETTLE_MS)).toBe(false)
        expect(seekSettling({ time: 190, at: 5000 }, 100.4, 4000)).toBe(false)
    })
})

describe("AniList progress only at the end", () => {
    it("sends video-completed once at 80 %, never below", () => {
        expect(shouldSendCompleted(false, 79.9, 100)).toBe(false)
        expect(shouldSendCompleted(false, 80, 100)).toBe(true)
        expect(shouldSendCompleted(true, 95, 100)).toBe(false)
        expect(shouldSendCompleted(false, 10, 0)).toBe(false)
    })

    // A KickAssAnime HLS stream whose segments mpv refused jumped from 0:03 to 24:01 and "ended"; the
    // player counted it as watched and auto next ran through episodes 1–8
    it("does not count a jump of a broken stream to its end as played", () => {
        let played = 0
        let previous = 0
        for (const p of [0.5, 1, 1.5, 2, 2.5, 3, 1441]) {
            played = playedPosition(played, previous, p)
            previous = p
        }
        expect(played).toBe(3)
        // ticks at the end after the jump do not move it either
        expect(playedPosition(played, 1441, 1441)).toBe(3)
        expect(shouldSendCompleted(false, played, 1441)).toBe(false)
        expect(endedEarly(played, 1441)).toBe(true)
    })

    it("counts normal playback, fast playback and a start further in", () => {
        expect(playedPosition(100, 100, 100.5)).toBe(100.5)
        expect(playedPosition(100, 100, 102)).toBe(102)
        // continuity start at 600 s: the first tick is a jump, the next one counts
        expect(playedPosition(0, 0, 600)).toBe(0)
        expect(playedPosition(0, 600, 600.5)).toBe(600.5)
        // backwards (rewind outside seekTo) keeps the last played position
        expect(playedPosition(300, 300, 250)).toBe(300)
    })

    it("an end near the duration is a real end, also of a short clip or an unknown duration", () => {
        expect(endedEarly(1420, 1441)).toBe(false)
        expect(endedEarly(39.5, 40)).toBe(false)
        expect(endedEarly(19.5, 20)).toBe(false)
        expect(endedEarly(4, 8)).toBe(false)
        expect(endedEarly(0, 0)).toBe(false)
        expect(endedEarly(5, Number.NaN)).toBe(false)
    })

    it("a short clip cut off long before its end is early, not the next episode", () => {
        // a 20 s clip whose stream stopped at 5 s (test add-on server) started auto next
        expect(endedEarly(5, 20)).toBe(true)
        expect(endedEarly(3, 25)).toBe(true)
        expect(endedEarly(60, 100)).toBe(true)
        expect(endedEarly(80, 100)).toBe(false)
    })
})

describe("previous and next episode", () => {
    const episodes = [7, 1, 3].map(progressNumber => ({ progressNumber }))
    it("goes over gaps in the library (Jellyfin 1, 3, 7: after 1 comes 3)", () => {
        expect(adjacentEpisodes(episodes, 1)).toEqual({ previous: null, next: { progressNumber: 3 } })
        expect(adjacentEpisodes(episodes, 3)).toEqual({ previous: { progressNumber: 1 }, next: { progressNumber: 7 } })
        expect(adjacentEpisodes(episodes, 7)).toEqual({ previous: { progressNumber: 3 }, next: null })
    })
    it("keeps ±1 for a full list, so auto next has a countdown", () => {
        const full = [1, 2, 3].map(progressNumber => ({ progressNumber }))
        expect(adjacentEpisodes(full, 2)).toEqual({ previous: { progressNumber: 1 }, next: { progressNumber: 3 } })
        expect(endAction(null, true, !!adjacentEpisodes(episodes, 1).next)).toBe("countdown")
        expect(adjacentEpisodes([], 1)).toEqual({ previous: null, next: null })
    })
})

describe("previous and next episode of what plays (library, torrent, debrid)", () => {
    const special = { progressNumber: 0, type: "special" }
    const main = [1, 2, 4].map(progressNumber => ({ progressNumber, type: "main" }))
    const all = [special, ...main, { progressNumber: 3, type: "nc" }]
    it("a special or an opening (number 0) has no next episode, never episode 1", () => {
        expect(episodesAround(all, special)).toEqual({ previous: null, next: null })
        expect(episodesAround(all, { progressNumber: 0, type: "nc" })).toEqual({ previous: null, next: null })
        expect(episodesAround(all, undefined)).toEqual({ previous: null, next: null })
    })
    it("goes over gaps and never to a special", () => {
        expect(episodesAround(all, main[1])).toEqual({ previous: main[0], next: main[2] })
        expect(episodesAround(all, main[0]).previous).toBeNull()
        expect(episodesAround(all, main[2]).next).toBeNull()
    })
    it("an episode or list without a kind counts as main; a main episode 0 goes on to 1", () => {
        const plain = [0, 1].map(progressNumber => ({ progressNumber }))
        expect(episodesAround(plain, { progressNumber: 0 }).next).toEqual({ progressNumber: 1 })
    })
})

describe("the quality that plays", () => {
    it("reads it from the quality, else from the addon's own texts", () => {
        expect(runningQuality("1080p", undefined)).toBe("1080p")
        expect(runningQuality("HLS 720P - Server 2", undefined)).toBe("720p")
        const choices = [
            { quality: "a#0", name: "Addon", description: "Show S01E01 2160p HEVC" },
            { quality: "a#1", name: "Addon 4k", description: "" },
            { quality: "a#2", name: "Addon", description: "Show" },
        ]
        expect(runningQuality("a#0", choices)).toBe("2160p")
        expect(runningQuality("a#1", choices)).toBe("4K")
        expect(runningQuality("a#2", choices)).toBeNull()
        expect(runningQuality(undefined, undefined)).toBeNull()
    })
})

describe("auto next and sleep timer", () => {
    it("the episode sleep timer stops instead of playing on", () => {
        expect(endAction("episode", true, true)).toBe("stop-sleep")
        expect(endAction(null, true, true)).toBe("countdown")
        expect(endAction(null, true, false)).toBe("play-next")
        expect(endAction(Date.now() + 1000, false, true)).toBe("none")
    })
    it("in picture in picture or behind another app the next episode starts at once: timers stand still there", () => {
        expect(endAction(null, true, true, false, false)).toBe("play-next")
        expect(endAction("episode", true, true, false, false)).toBe("stop-sleep")
        expect(endAction(null, false, true, false, false)).toBe("none")
        expect(endAction(null, true, true, true, false)).toBe("none")
    })
    it("a closed player starts nothing: no countdown, no next episode", () => {
        expect(endAction(null, true, true, true)).toBe("none")
        expect(endAction(null, true, false, true)).toBe("none")
        expect(endAction("episode", true, true, true)).toBe("none")
    })

    it("an end counts again once the episode plays on from earlier (device run 06.11.: seek back, second end did nothing)", () => {
        expect(stillEnded(true, "playing")).toBe(false)
        expect(stillEnded(true, "paused")).toBe(true)
        expect(stillEnded(true, "buffering")).toBe(true)
        expect(stillEnded(false, "ended")).toBe(false)
    })

    it("Play on the last frame of a finished file starts it again (device run 26.11.: Play at 0:09/0:10 did nothing)", () => {
        expect(playsFromStart(true, 10, 10)).toBe(true)
        expect(playsFromStart(true, 9.6, 10)).toBe(true)
        expect(playsFromStart(true, 9, 10)).toBe(false)
        expect(playsFromStart(false, 10, 10)).toBe(false)
        expect(playsFromStart(true, 0, 0)).toBe(false)
    })

    it("counts down 5 seconds, then plays; cancelled stays cancelled", () => {
        let s: number | null = AUTO_NEXT_SECONDS
        let ticks = 0
        let played = false
        while (s !== null) {
            const r = countdownTick(s)
            s = r.seconds
            played = r.play
            ticks++
        }
        expect(ticks).toBe(5)
        expect(played).toBe(true)
        expect(countdownTick(null)).toEqual({ seconds: null, play: false })
    })

    it("minutes become an end time, episode stays episode", () => {
        expect(sleepTimerFrom(30, 1000)).toBe(1000 + 30 * 60_000)
        expect(sleepTimerFrom("episode", 1000)).toBe("episode")
        expect(sleepTimerRemainingMs(5000, 2000)).toBe(3000)
        expect(sleepTimerRemainingMs("episode", 2000)).toBeNull()
    })
})

describe("episode switch (M1, M2)", () => {
    it("time, end and position only count once the file of the episode on screen is open", () => {
        // episode 1 plays, episode 2 was picked and still loads (or never opens)
        expect(ofOpenEpisode("offline-1", "offline-1")).toBe(true)
        expect(ofOpenEpisode("offline-1", "offline-2")).toBe(false)
        expect(ofOpenEpisode(undefined, "offline-2")).toBe(false)
        // between two streams there is no episode at all
        expect(ofOpenEpisode(undefined, undefined)).toBe(false)
        expect(ofOpenEpisode("offline-2", "offline-2")).toBe(true)
    })
})

describe("track memory per anime", () => {
    it("lets a wish language win over the track remembered by its name", () => {
        const tracks = [{ id: 1, type: "sub", lang: "eng", title: "Full" }, { id: 2, type: "sub", lang: "ger", title: "Voll" }]
        const memory = rememberTrack({ "7": { audio: "jpn", audioTitle: "Stereo" } }, 7, "sub", tracks[0])
        expect(pickTrack(tracks, "sub", memory["7"].sub, ["de"], [], memory["7"].subTitle)).toBe(1)
        const wished = rememberLanguage(memory, 7, "sub", "de")
        expect(wished["7"]).toEqual({ audio: "jpn", audioTitle: "Stereo", sub: "de" })
        expect(pickTrack(tracks, "sub", wished["7"].sub, ["de"], [], wished["7"].subTitle)).toBe(2)
        expect(rememberLanguage({}, 7, "audio", "ja")).toEqual({ "7": { audio: "ja" } })
    })

    const tracks: PlayerTrack[] = [
        { id: 1, type: "audio", lang: "jpn", title: "Japanese" },
        { id: 2, type: "audio", lang: "eng", title: "English" },
        { id: 1, type: "sub", lang: "eng", title: "Full" },
        { id: 2, type: "sub", lang: "ger", title: "Deutsch" },
    ]

    it("the remembered language wins over the preferred order", () => {
        expect(pickTrack(tracks, "audio", "eng", languageList("jpn,jp"))).toBe(2)
        expect(pickTrack(tracks, "sub", "ger", languageList("en,eng"))).toBe(2)
    })

    it("falls back to the preferred languages in their order", () => {
        expect(pickTrack(tracks, "audio", null, languageList("jpn,jp,jap,japanese"))).toBe(1)
        expect(pickTrack(tracks, "sub", "fre", languageList("ger, eng"))).toBe(2)
        expect(pickTrack(tracks, "audio", null, languageList("spa"))).toBeNull()
    })

    it("shows subtitles without a preferred match like the web player: default track, else the first, unless none", () => {
        expect(pickTrack(tracks, "sub", null, languageList("spa"))).toBe(1)
        const flagged = tracks.map(t => t.type === "sub" && t.id === 2 ? { ...t, isDefault: true } : t)
        expect(pickTrack(flagged, "sub", null, languageList("spa"))).toBe(2)
        expect(pickTrack(tracks, "sub", null, languageList("none"))).toBe(-1)
        expect(pickTrack(tracks.filter(t => t.type === "audio"), "sub", null, ["eng"])).toBeNull()
    })

    it("skips blacklisted subtitle tracks while another is left (Subtitle blacklist)", () => {
        const signs: PlayerTrack[] = [
            { id: 1, type: "sub", lang: "eng", title: "Signs & Songs", isDefault: true },
            { id: 2, type: "sub", lang: "eng", title: "Full Subtitles" },
        ]
        expect(pickTrack(signs, "sub", null, ["eng"])).toBe(1)
        expect(pickTrack(signs, "sub", null, ["eng"], ["signs & songs"])).toBe(2)
        expect(pickTrack(signs, "sub", null, ["spa"], ["signs"])).toBe(2)
        // a single track stays, whatever its name
        expect(pickTrack(signs.slice(0, 1), "sub", null, ["eng"], ["signs"])).toBe(1)
    })

    it("remembers off for subtitles and the language per anime", () => {
        let memory = rememberTrack({}, 21, "sub", null)
        expect(pickTrack(tracks, "sub", memory["21"].sub, ["eng"])).toBe(-1)
        memory = rememberTrack(memory, 21, "audio", tracks[1])
        memory = rememberTrack(memory, 99, "audio", tracks[0])
        expect(memory).toEqual({ "21": { sub: "off", audio: "eng", audioTitle: "English" }, "99": { audio: "jpn", audioTitle: "Japanese" } })
    })

    it("a preferred language finds its other codes too (N1), the exact code first and the order of the languages kept", () => {
        const regional: PlayerTrack[] = [
            { id: 1, type: "sub", lang: "en-US", title: "" },
            { id: 2, type: "sub", lang: "de-DE", title: "Deutsch" },
            { id: 1, type: "audio", lang: "en-US", title: "" },
            { id: 2, type: "audio", lang: "ja", title: "" },
        ]
        expect(pickTrack(regional, "sub", null, languageList("de,ger,deu,german"))).toBe(2)
        expect(pickTrack(regional, "audio", null, languageList("jpn,jp,jap,japanese"))).toBe(2)
        expect(pickTrack(regional, "sub", null, languageList("en,eng,english"))).toBe(1)
        expect(pickTrack([...regional, { id: 3, type: "sub", lang: "eng", title: "" }], "sub", null, languageList("en,eng,english"))).toBe(3)
        expect(pickTrack([{ id: 1, type: "sub", lang: "eng", title: "" }, regional[1]], "sub", null, languageList("ger,eng"))).toBe(2)
        // remembered for this anime, the next episode writes the code differently
        expect(pickTrack(regional, "audio", "jpn", languageList("en,eng"))).toBe(2)
    })

    it("two tracks of one language: the picked one also in the next episode (N3), values of 4.6.0 as before", () => {
        const twins: PlayerTrack[] = [
            { id: 1, type: "sub", lang: "eng", title: "Signs & Songs" },
            { id: 2, type: "sub", lang: "eng", title: "" },
        ]
        const pick = (track: PlayerTrack, list = twins, blacklist: string[] = []) => {
            const memory = rememberTrack({}, 21, "sub", track)["21"]
            return pickTrack(list, "sub", memory.sub, ["eng"], blacklist, memory.subTitle)
        }
        expect(pick(twins[1])).toBe(2)
        expect(pick(twins[0])).toBe(1)
        // picked by hand, so the blacklist does not take it away
        expect(pick(twins[0], twins, ["signs"])).toBe(1)
        // the next episode names them differently: the language counts as before
        expect(pick({ ...twins[1], title: "Full" })).toBe(1)
        // only the language is known
        expect(pickTrack(twins, "sub", "eng", ["ger"])).toBe(1)
        expect(rememberTrack({ "21": { sub: "eng", subTitle: "Full", audio: "jpn" } }, 21, "sub", null)).toEqual({ "21": { sub: "off", audio: "jpn" } })
    })

    it("turns subtitles off with sid=no, never mpv's -1 (= auto, which shows the default subtitle again)", () => {
        expect(mpvTrackValue(-1)).toBe("no")
        expect(mpvTrackValue(0)).toBe("no")
        expect(mpvTrackValue(3)).toBe("3")
        // a remembered "off" on the next load sends the same "no"
        const off = rememberTrack({}, 21, "sub", null)["21"].sub
        expect(mpvTrackValue(pickTrack(tracks, "sub", off, ["eng"]) ?? 0)).toBe("no")
    })

    it("the look applied on load and on every track change never selects or hides a track", () => {
        const sent = [
            ...(["ass", "text", null] as const).flatMap(kind => subtitleLookProperties(playerDefaults, kind, 1)),
            ...(["contain", "cover", "fill"] as const).flatMap(pictureFitProperties),
            ...colourProperties(true, playerDefaults.videoEnhancement),
        ].map(([name]) => name)
        expect(sent.filter(name => ["sid", "sub", "secondary-sid", "sub-visibility", "sub-auto"].includes(name))).toEqual([])
    })
})

describe("track list read", () => {
    const noWait = () => Promise.resolve()

    it("reads again while mpv is still adding subtitle files (empty list)", async () => {
        const answers: number[][] = [[], [], [1, 2]]
        let reads = 0
        const list = await readTrackList(() => Promise.resolve(answers[reads++]), () => true, noWait)
        expect(list).toEqual([1, 2])
        expect(reads).toBe(3)
    })

    it("stops after TRACK_LIST_READS, on errors and when the view is gone", async () => {
        let reads = 0
        expect(await readTrackList(() => {
            reads++
            return Promise.reject(new Error("timeout"))
        }, () => true, noWait)).toEqual([])
        expect(reads).toBe(TRACK_LIST_READS)
        reads = 0
        expect(await readTrackList(() => Promise.resolve([] as number[]), () => reads++ < 1, noWait)).toEqual([])
    })
})

describe("server track numbers", () => {
    it("maps MKV track numbers to mpv ids and back", () => {
        const subs = [{ number: 5 }, { number: 3 }, { number: 4 }]
        expect(mkvNumberToMpvId(subs, 3)).toBe(1)
        expect(mkvNumberToMpvId(subs, 5)).toBe(3)
        expect(mkvNumberToMpvId(subs, -1)).toBe(-1)
        expect(mkvNumberToMpvId(subs, 9)).toBeNull()
        expect(mpvIdToMkvNumber(subs, 2)).toBe(4)
        expect(mpvIdToMkvNumber(subs, 0)).toBe(-1)
    })
})

describe("lock screen next/previous episode", () => {
    it("offers only what the player has", () => {
        expect(sessionQueue(true, false)).toEqual({ hasNext: "true", hasPrevious: "false" })
        expect(sessionQueue(false, true)).toEqual({ hasNext: "false", hasPrevious: "true" })
        expect(sessionQueue(false, false)).toEqual({ hasNext: "false", hasPrevious: "false" })
    })

    it("a press plays that episode, a stale or unknown press nothing", () => {
        expect(remoteEpisode("next", true, false)).toBe("next")
        expect(remoteEpisode("previous", true, true)).toBe("previous")
        expect(remoteEpisode("next", false, true)).toBeNull()
        expect(remoteEpisode("previous", true, false)).toBeNull()
        expect(remoteEpisode("stop", true, true)).toBeNull()
    })
})

describe("picture in picture", () => {
    it("never during cast", () => {
        expect(canEnterPip(true, true)).toBe(false)
        expect(canEnterPip(false, true)).toBe(true)
        expect(canEnterPip(false, false)).toBe(false)
    })

    it("clamps the ratio to 2.39:1", () => {
        expect(pipAspectRatio(1920, 1080)).toBeCloseTo(16 / 9)
        expect(pipAspectRatio(3840, 1080)).toBe(2.39)
        expect(pipAspectRatio(100, 1000)).toBeCloseTo(1 / 2.39)
        expect(pipAspectRatio(0, 0)).toBeCloseTo(16 / 9)
    })
})

describe("skip segments", () => {
    it("builds opening and ending from AniSkip", () => {
        const segments = aniSkipSegments({ op: { interval: { startTime: 3, endTime: 92 } }, ed: { interval: { startTime: 1300, endTime: 1390 } } }, 1420)
        expect(segments).toEqual([{ start: 0, end: 92, label: "Opening" }, { start: 1300, end: 1390, label: "Ending" }])
        expect(activeSkipSegment(segments, 50)?.label).toBe("Opening")
        expect(activeSkipSegment(segments, 92)).toBeNull()
        expect(aniSkipSegments(undefined, 100)).toEqual([])
    })
})

describe("IntroDB segments", () => {
    it("clamps to the duration and leaves out parts that start at or past the end", () => {
        const segments = introDbSegmentsOf({ recap: { start: 0, end: 40 }, intro: { start: 40, end: 130 }, outro: { start: 1380, end: 1500 } }, 1420)
        expect(segments).toEqual([
            { start: 0, end: 40, label: "Recap" }, { start: 40, end: 130, label: "Opening" }, { start: 1380, end: 1420, label: "Ending" },
        ])
        expect(introDbSegmentsOf({ intro: { start: 1420, end: 1500 }, outro: null }, 1420)).toEqual([])
        expect(introDbSegmentsOf(null, 1420)).toEqual([])
        expect(introDbSegmentsOf({ intro: { start: 10, end: 90 } }, 0)).toEqual([])
    })

    it("adds an extra segment only when it overlaps no primary one", () => {
        const primary = [{ start: 0, end: 90, label: "Opening" }, { start: 1300, end: 1390, label: "Ending" }]
        const extra = [{ start: 80, end: 100, label: "Opening" }, { start: 100, end: 140, label: "Recap" }, { start: 1390, end: 1420, label: "Ending" }]
        expect(mergeSkipSegments(primary, extra)).toEqual([
            { start: 0, end: 90, label: "Opening" }, { start: 100, end: 140, label: "Recap" },
            { start: 1300, end: 1390, label: "Ending" }, { start: 1390, end: 1420, label: "Ending" },
        ])
        expect(mergeSkipSegments([], extra.slice(1, 2))).toEqual([{ start: 100, end: 140, label: "Recap" }])
    })
})

describe("time format", () => {
    it("formats like the old player", () => {
        expect(formatTime(65)).toBe("1:05")
        expect(formatTime(3725)).toBe("1:02:05")
        expect(formatTime(Number.NaN)).toBe("0:00")
    })
})

describe("playback state", () => {
    it("trusts mpv's state over its isPlaying flag", () => {
        // expo-mpv can report "playing" with isPlaying false (pause event before the source was set)
        expect(isPlayingState("playing", false)).toBe(true)
        expect(isPlayingState("paused", true)).toBe(false)
        expect(isPlayingState("ended", true)).toBe(false)
        expect(isPlayingState("idle", true)).toBe(false)
        expect(isPlayingState("buffering", true)).toBe(true)
        expect(isPlayingState("loading", false)).toBe(false)
    })
})

describe("pictureFitProperties", () => {
    it("keeps, crops or stretches the picture like the settings' Picture page", () => {
        expect(pictureFitProperties("contain")).toEqual([["keepaspect", "yes"], ["panscan", "0.0"], ["sub-ass-force-margins", "no"]])
        expect(pictureFitProperties("cover")).toEqual([["keepaspect", "yes"], ["panscan", "1.0"], ["sub-use-margins", "yes"], ["sub-ass-force-margins", "yes"]])
        expect(pictureFitProperties("fill")).toEqual([["keepaspect", "no"], ["panscan", "0.0"], ["sub-ass-force-margins", "no"]])
    })

    it("zoomed to fill, subtitles are placed on the screen, not on the cropped video's off-screen bottom", () => {
        const look = new Map<string, string>([["sub-use-margins", "no"], ...pictureFitProperties("cover")])
        expect(look.get("sub-use-margins")).toBe("yes")
        const contain = new Map<string, string>([["sub-use-margins", "no"], ...pictureFitProperties("contain")])
        expect(contain.get("sub-use-margins")).toBe("no")
    })
})

describe("stream headers for mpv", () => {
    it("sets nothing for a stream that comes through the proxy", () => {
        expect(mpvHeaderOptions(undefined)).toEqual([])
    })

    it("writes the headers as mpv's list, with commas inside a value escaped", () => {
        expect(mpvHeaderOptions({
            Origin: "https://site.example",
            Referer: "https://site.example/player?id=1&ln=ja-JP",
            "User-Agent": "Mozilla/5.0 (KHTML, like Gecko) Chrome/139.0.0.0",
        })).toEqual([["http-header-fields",
            "Origin: https://site.example,Referer: https://site.example/player?id=1&ln=ja-JP,User-Agent: Mozilla/5.0 (KHTML\\, like Gecko) Chrome/139.0.0.0"]])
    })

    it("clears the list for a source without headers and drops what could split a header", () => {
        expect(mpvHeaderOptions({})).toEqual([["http-header-fields", ""]])
        expect(mpvHeaderOptions({ " ": "x", Referer: "a\r\nX-Injected: 1", Origin: "https://ok.example" }))
            .toEqual([["http-header-fields", "Origin: https://ok.example"]])
    })
})

describe("the previous and next episode", () => {
    it("play on in the player, on the page only while it plays", () => {
        expect(stepPlays(false, false)).toBe(true)
        expect(stepPlays(true, true)).toBe(true)
        expect(stepPlays(true, false)).toBe(false)
    })
})

describe("the player's episode title", () => {
    const de = (_en: string, german: string) => german
    const en = (english: string) => english
    it("translates the core's plain \"Episode N\", keeps a real title", () => {
        expect(playerEpisodeTitle("Episode 4", 4, de)).toBe("Folge 4")
        expect(playerEpisodeTitle("Episode 4", 4, en)).toBe("Episode 4")
        expect(playerEpisodeTitle("The Stone World", 1, de)).toBe("The Stone World")
        expect(playerEpisodeTitle("Special 2", 2, de)).toBe("Special 2")
    })
    it("writes a backtick as the apostrophe it stands for, like the episode list", () => {
        expect(playerEpisodeTitle("The Hero`s Party", 1, de)).toBe("The Hero's Party")
    })
    it("falls back to the progress number, else nothing", () => {
        expect(playerEpisodeTitle("", 3, de)).toBe("Folge 3")
        expect(playerEpisodeTitle(undefined, undefined, de)).toBe("")
    })
})

describe("the sleep timer's marked option", () => {
    it("is the minutes picked while their timer runs", () => {
        const until = sleepTimerFrom(30, 1_000) as number
        expect(sleepTimerChoice(until, { until, minutes: 30 })).toBe(30)
    })
    it("is none once the timer is off, at the end of the episode or set anew", () => {
        const until = sleepTimerFrom(30, 1_000) as number
        expect(sleepTimerChoice(null, { until, minutes: 30 })).toBeNull()
        expect(sleepTimerChoice("episode", { until, minutes: 30 })).toBeNull()
        expect(sleepTimerChoice(until + 1, { until, minutes: 30 })).toBeNull()
        expect(sleepTimerChoice(until, null)).toBeNull()
    })
})

describe("a source's own mpv options and audio files", () => {
    it("sets only the options of the fixed list, with valid values, each name once", () => {
        expect(Object.keys(MPV_SOURCE_OPTIONS)).toEqual(["user-agent", "referrer", "network-timeout"])
        expect(sourceMpvOptions({ mpvOptions: [
            ["user-agent", "Mozilla/5.0 (X11, Linux)"],
            ["referrer", "https://site.example.invalid/"],
            ["referrer", "https://other.example.invalid/"],
            ["network-timeout", "30"],
            ["audio-file", "https://cdn.example.invalid/a.m4a"],
            ["script", "/sdcard/evil.lua"],
            ["http-header-fields", "Cookie: x"],
            ["user-agent", "bad\nline"],
            ["toString", "x"],
            ["network-timeout", "1; quit"],
            ["referrer"],
        ] })).toEqual([
            ["user-agent", "Mozilla/5.0 (X11, Linux)"],
            ["referrer", "https://site.example.invalid/"],
            ["network-timeout", "30"],
        ])
        expect(sourceMpvOptions({ mpvOptions: [["referrer", "javascript:alert(1)"], ["user-agent", "  "]] })).toEqual([])
    })

    it("a stream without them (every other source) gets none", () => {
        expect(sourceMpvOptions({ streamUrl: "https://cdn.example.invalid/v.m3u8" })).toEqual([])
        expect(sourceMpvOptions(undefined)).toEqual([])
        expect(sourceAudioFiles({ streamUrl: "https://cdn.example.invalid/v.m3u8" })).toEqual([])
        expect(sourceAudioFiles(null)).toEqual([])
    })

    it("opens online streams without the start buffer and the second hls connection, every other file as before", () => {
        expect(streamOpenOptions(true)).toEqual([["cache-pause-initial", "no"], ["demuxer-lavf-o", `http_multiple=0,protocol_whitelist="file,http,https,httpproxy,tcp,tls,crypto,data"`]])
        expect(streamOpenOptions(false)).toEqual([["cache-pause-initial", "yes"], ["demuxer-lavf-o", ""]])
    })

    it("sets every option of the list, the ones a source leaves out back to mpv's defaults (quality/server change)", () => {
        expect(sourceMpvOptionValues([["referrer", "https://site.example.invalid/"]])).toEqual([
            ["user-agent", "libmpv"],
            ["referrer", "https://site.example.invalid/"],
            ["network-timeout", "60"],
        ])
        // the next source in the same view without options: nothing of the one before stays
        expect(sourceMpvOptionValues(sourceMpvOptions({ streamUrl: "https://cdn.example.invalid/v.m3u8" }))).toEqual([
            ["user-agent", "libmpv"],
            ["referrer", ""],
            ["network-timeout", "60"],
        ])
    })

    it("takes the separate audio files with whole addresses only", () => {
        expect(sourceAudioFiles({ audioTracks: [
            { url: "https://cdn.example.invalid/a.m4a", language: "Japanese" },
            { url: "file:///data/a.m4a" },
            { url: "/relative/a.m4a", language: "German" },
            { url: "content://x", language: "German" },
            "https://cdn.example.invalid/b.m4a",
        ] })).toEqual([
            { url: "https://cdn.example.invalid/a.m4a", language: "Japanese" },
            { url: "file:///data/a.m4a", language: "" },
        ])
    })
})

describe("holding the extension host while a stream plays", () => {
    it("holds once at the start and lets go once when the player closes", async () => {
        const calls: string[] = []
        const stop = holdHostWhilePlaying(true, async () => (calls.push("hold"), 1), async () => (calls.push("release"), 0))
        expect(calls).toEqual(["hold"])
        stop?.()
        expect(calls).toEqual(["hold", "release"])
    })

    it("holds while a host stream plays or stays open in full; a paused mini player lets the idle unbind count", () => {
        expect(holdsHostNow(true, true, false)).toBe(true)
        expect(holdsHostNow(true, false, false)).toBe(true)
        expect(holdsHostNow(true, true, true)).toBe(true)
        expect(holdsHostNow(true, false, true)).toBe(false)
        expect(holdsHostNow(false, true, false)).toBe(false)
    })

    it("a stream of any other provider holds nothing (the host's process is not started)", () => {
        const calls: string[] = []
        expect(holdHostWhilePlaying(false, async () => (calls.push("hold"), 1), async () => (calls.push("release"), 0))).toBeUndefined()
        expect(calls).toEqual([])
    })

    it("a failing host neither throws nor leaves a rejection", async () => {
        const stop = holdHostWhilePlaying(true, () => Promise.reject(new Error("gone")), () => Promise.reject(new Error("gone")))
        expect(() => stop?.()).not.toThrow()
        await new Promise(resolve => setTimeout(resolve, 0))
    })

    it("without the host the calls do nothing", async () => {
        expect(await holdHost()).toBe(0)
        expect(await releaseHost()).toBe(0)
        expect(() => holdHostWhilePlaying(true, holdHost, releaseHost)?.()).not.toThrow()
        // only the host's own sources hold it; the JS providers never do
        expect(isHostProvider("aniyomi-123")).toBe(true)
        expect(isHostProvider("hianime")).toBe(false)
        expect(isHostProvider("aniyomi-")).toBe(false)
    })
})

describe("seekOver", () => {
    it("is a seek that landed, or one beside its target after a minute", () => {
        expect(seekOver({ time: 702, at: 0 }, 702.4, 500)).toBe(true)
        expect(seekOver({ time: 702, at: 0 }, 698, 500)).toBe(false)
        expect(seekOver({ time: 702, at: 0 }, 760, 61_000)).toBe(true)
        expect(seekOver(null, 1, 2)).toBe(false)
    })
})

describe("strayedToEnd", () => {
    it("is the end of a stream that gave up, also in the middle of a seek", () => {
        expect(strayedToEnd(1560, 1560, 424, 702)).toBe(true)
        expect(strayedToEnd(1559.2, 1560, 424, null)).toBe(true)
    })

    it("is no end that was watched or asked for, and no other place", () => {
        expect(strayedToEnd(1560, 1560, 1559.5, null)).toBe(false)
        expect(strayedToEnd(1560, 1560, 424, 1558)).toBe(false)
        expect(strayedToEnd(702, 1560, 424, 702)).toBe(false)
        expect(strayedToEnd(10, 0, 5, null)).toBe(false)
    })
})
