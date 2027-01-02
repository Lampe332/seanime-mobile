import type { Translate } from "@/lib/language/app-language"
import { episodeTitleText } from "@/features/entry/logic/episode-row"
import { trackLanguage, trackLanguageName } from "./track-names"

/*
 * Pure rules of the player, without React or a native module:
 * - centre buttons and double tap −5/+10 s; both steps can be changed in the settings to one of SEEK_STEP_OPTIONS
 * - the time bar only scrubs after 10 px sideways; a vertical swipe or a cancelled touch never moves the video
 * - swipes change nothing: no seeking, no brightness, no volume
 * - "video-completed" (the server's AniList update) goes out once at 80 %
 * - picture in picture never during cast, its ratio clamped to 2.39:1
 */

export const SEEK_BACK_SECONDS = 5
export const SEEK_FORWARD_SECONDS = 10
export const SEEK_STEP_OPTIONS = [5, 10, 15, 30] as const
export const DOUBLE_TAP_MS = 280
export const LONG_PRESS_MS = 450
export const HIDE_DELAY_MS = 5000
export const BOOST_RATE = 2
const SEEKBAR_SLOP_PX = 10
export const AUTO_NEXT_SECONDS = 5
export const COMPLETION_RATIO = 0.8
const PIP_MAX_RATIO = 2.39

export type Side = "left" | "right"

export function clampTime(time: number, duration: number) {
    const t = Math.max(0, time)
    return duration > 0 && Number.isFinite(duration) ? Math.min(duration, t) : t
}

export function sideOf(x: number, width: number): Side {
    return x < width / 2 ? "left" : "right"
}

/* ── Long press = 2x ────────────────────────────────────────────────────── */

/** A long press only speeds up a playing video. Worklet: runs on the UI thread, a busy JS thread does not delay it. */
export function canHold(paused: boolean) {
    "worklet"
    return !paused
}

/** The rate mpv plays: BOOST_RATE while held, otherwise the chosen rate, so letting go returns to it (also 1.5x etc.). */
export function heldRate(holding: boolean, chosen: number) {
    "worklet"
    return holding ? BOOST_RATE : chosen
}

/* ── Double tap ─────────────────────────────────────────────────────────── */

/** After a double tap, each further tap on the same side within this time seeks again (like YouTube / MX Player). */
export const SEEK_STREAK_MS = 500
/** A seek's target counts as the position until mpv reports the new one, at most this long. */
export const SEEK_SETTLE_MS = 1500

/** time: the touch's own timestamp (nativeEvent.timestamp, ms), not when JS handled it. streak: a double tap ran. */
export type TapMemory = { time: number, side: Side, streak: boolean } | null

/**
 * A second tap on the same side within DOUBLE_TAP_MS is a double tap. While a streak runs, every further tap on the
 * same side within SEEK_STREAK_MS of the last one seeks again. Another side, a pause or a clock going back ends it.
 */
export function classifyTap(previous: TapMemory, now: number, side: Side): { double: boolean, memory: TapMemory } {
    const gap = previous ? now - previous.time : -1
    const window = previous?.streak ? SEEK_STREAK_MS : DOUBLE_TAP_MS
    const double = !!previous && previous.side === side && gap >= 0 && gap < window
    return { double, memory: { time: now, side, streak: double } }
}

export type PendingSeek = { time: number, at: number } | null

/** Where a relative seek starts: a seek still settling (mpv reports the old time until it lands), else the position. */
export function seekBase(currentTime: number, pending: PendingSeek, now: number): number {
    return pending && now - pending.at >= 0 && now - pending.at < SEEK_SETTLE_MS ? pending.time : currentTime
}

/** Whether mpv still reports the time from before a seek: drawn, the bar would jump back (and an opening just skipped would come again). */
export function seekSettling(pending: PendingSeek, position: number, now = Date.now()): boolean {
    return !!pending && now - pending.at >= 0 && now - pending.at < SEEK_SETTLE_MS && Math.abs(position - pending.time) >= 1
}

/** mpv gives up a seek without data long before this */
const SEEK_OVER_MS = 60_000

/** The seek landed, or beside its target long ago */
export function seekOver(pending: PendingSeek, position: number, now = Date.now()): boolean {
    return !!pending && (Math.abs(position - pending.time) < 1 || now - pending.at > SEEK_OVER_MS)
}

/** A stored seek step, or the fallback when it is not one of SEEK_STEP_OPTIONS (old or broken value). */
export function seekStep(value: unknown, fallback: number): number {
    return SEEK_STEP_OPTIONS.includes(value as typeof SEEK_STEP_OPTIONS[number]) ? value as number : fallback
}

export function doubleTapSeekSeconds(side: Side, back: number = SEEK_BACK_SECONDS, forward: number = SEEK_FORWARD_SECONDS) {
    return side === "left" ? -seekStep(back, SEEK_BACK_SECONDS) : seekStep(forward, SEEK_FORWARD_SECONDS)
}

/* ── Time bar ───────────────────────────────────────────────────────────── */

export type ScrubState =
    | { phase: "idle" }
    | { phase: "pending", startX: number, startY: number }
    | { phase: "scrubbing", ratio: number }

export const SCRUB_IDLE: ScrubState = { phase: "idle" }

export function scrubDown(x: number, y: number): ScrubState {
    return { phase: "pending", startX: x, startY: y }
}

/** x/width in the bar's own coordinates. A vertical move releases the touch, under 10 px sideways nothing happens. */
export function scrubMove(state: ScrubState, x: number, y: number, width: number): ScrubState {
    if (state.phase === "idle") return state
    if (state.phase === "pending") {
        const dx = x - state.startX
        const dy = y - state.startY
        if (Math.abs(dy) > SEEKBAR_SLOP_PX && Math.abs(dy) > Math.abs(dx)) return SCRUB_IDLE
        if (Math.abs(dx) < SEEKBAR_SLOP_PX) return state
    }
    return { phase: "scrubbing", ratio: ratioAt(x, width) }
}

/**
 * Where the video goes when the finger lifts: a touch that never moved sideways is a tap and jumps to where it went
 * down (Android's lift event can report x 0 in the box: the tap went to 0:01); a scrub goes to its target. A bar not
 * measured yet never jumps to the start. Null = leave the video where it is.
 */
export function scrubUp(state: ScrubState, _x: number, width: number, duration: number): number | null {
    if (duration <= 0 || width <= 0) return null
    if (state.phase === "pending") return clampTime(ratioAt(state.startX, width) * duration, duration)
    if (state.phase === "scrubbing") return clampTime(state.ratio * duration, duration)
    return null
}

/** A seek from the time bar keeps playing what played when the finger went down */
export function playAfterBarSeek(playingAtTouch: boolean, target: number | null): boolean {
    return playingAtTouch && target !== null
}

/** Android took the touch over (Home or Back gesture): never a jump. */
export function scrubCancel(): { state: ScrubState, seekTo: null } {
    return { state: SCRUB_IDLE, seekTo: null }
}

function ratioAt(x: number, width: number) {
    if (width <= 0) return 0
    return Math.max(0, Math.min(1, x / width))
}

/* ── Progress ───────────────────────────────────────────────────────────── */

/**
 * Whether what mpv reports belongs to the episode on screen: only once that episode's file has opened. Until then (it
 * still loads, or never opens) a late time, end or pause is the last episode's and must not be kept for this one.
 */
export function ofOpenEpisode(openedId: string | undefined, currentId: string | undefined): boolean {
    return openedId !== undefined && openedId === currentId
}

/** True exactly once per episode: the first time playback reaches 80 %. The server then updates AniList. */
export function shouldSendCompleted(alreadySent: boolean, position: number, duration: number) {
    return !alreadySent && duration > 0 && position / duration >= COMPLETION_RATIO
}

/** Progress ticks every 500 ms; even at 4× speed a played step stays below this. */
const MAX_PLAYED_STEP_S = 5
/** An end more than this before the duration that playback never got near is a broken stream, not a finished episode. */
const EARLY_END_S = 30

/**
 * The position playback really reached. mpv keeps a stream open at its end (keep-open) when the demuxer gives up on it
 * (e.g. HLS segments it refuses), and the position then jumps to the duration: that jump is no playback, so neither the
 * 80 % mark nor the end may count it. A step forward of at most MAX_PLAYED_STEP_S counts; a seek of the player itself
 * sets the position directly.
 */
export function playedPosition(played: number, previous: number, position: number) {
    const step = position - previous
    return step > 0 && step <= MAX_PLAYED_STEP_S ? position : played
}

/**
 * The stream ended although playback never got near its end (see playedPosition): a playback error, never auto next.
 * A short clip gets a quarter of its length as margin (a 20 s clip that "ends" at 5 s is cut off too); an unknown
 * duration (0) cannot tell, so its end counts.
 */
export function endedEarly(played: number, duration: number) {
    if (!(duration > 0)) return false
    const margin = Math.min(EARLY_END_S, Math.max(MAX_PLAYED_STEP_S, duration / 4))
    return duration - played > margin
}

/** mpv reports the very end, or a frame before it */
const AT_END_S = 2

/**
 * mpv stands at the end without having got there: it gives up a stream it gets no data for, also in the middle of a
 * seek (`target`, null without one of ours under way), and reports the end as the place. `from`: the place before.
 */
export function strayedToEnd(position: number, duration: number, from: number, target: number | null): boolean {
    return duration > 0 && position >= duration - AT_END_S && endedEarly(target ?? from, duration)
}

/* ── Auto next and sleep timer ──────────────────────────────────────────── */

export type SleepTimer = number | "episode" | null

type EndAction = "stop-sleep" | "countdown" | "play-next" | "none"

/**
 * What happens when an episode ends. The sleep timer "end of episode" wins and stops; with auto next the next episode
 * waits for a 5 s countdown when there is one, otherwise the playlist decides. In picture in picture or behind another
 * app (`inFront` false) React Native's timers stand still: the next episode starts without a countdown.
 */
export function endAction(sleepTimer: SleepTimer, autoNext: boolean, hasNextEpisode: boolean, closing = false, inFront = true): EndAction {
    // a player the user closed (X, Back out of the mini player) starts nothing more: closed means stopped
    if (closing) return "none"
    if (sleepTimer === "episode") return "stop-sleep"
    if (!autoNext) return "none"
    return hasNextEpisode && inFront ? "countdown" : "play-next"
}

/**
 * The episodes before and after the current one: the closest progress numbers on either side, not just ±1. A library
 * or media server can miss episodes (1, 3, 7): after 1 comes 3, so auto next and Next do not stop at the gap.
 */
export function adjacentEpisodes<T extends { progressNumber: number }>(episodes: T[], current: number): { previous: T | null, next: T | null } {
    let previous: T | null = null
    let next: T | null = null
    for (const episode of episodes) {
        const number = episode.progressNumber
        if (number < current && (!previous || number > previous.progressNumber)) previous = episode
        if (number > current && (!next || number < next.progressNumber)) next = episode
    }
    return { previous, next }
}

/**
 * The episodes before and after the one that plays, for the buttons and auto next alike. A special or an opening has the
 * number 0, so the closest number after it was episode 1 (whatever the user had reached): it has no neighbours, and
 * no main episode leads to one.
 */
export function episodesAround<T extends { progressNumber: number, type?: string }>(episodes: T[], current: { progressNumber: number, type?: string } | null | undefined): { previous: T | null, next: T | null } {
    const main = (episode: { type?: string }) => !episode.type || episode.type === "main"
    if (!current || !main(current)) return { previous: null, next: null }
    return adjacentEpisodes(episodes.filter(main), current.progressNumber)
}

/** The resolution that plays ("1080p", "4K"): from the quality's name, else from the texts a stream addon gives with it */
export function runningQuality(quality: string | undefined, choices: { quality: string, name: string, description: string }[] | undefined): string | null {
    const choice = choices?.find(c => c.quality === quality)
    for (const text of [quality, choice?.name, choice?.description]) {
        const found = /(?<!\d)\d{3,4}p|\b[48]k\b/i.exec(text ?? "")?.[0]
        if (found) return /k$/i.test(found) ? found.toUpperCase() : found.toLowerCase()
    }
    return null
}

/**
 * Whether the episode still counts as ended after this mpv state. Playing again (after seeking back from the end) makes
 * the next end count again: auto next and the "end of episode" sleep timer fire each time.
 */
export function stillEnded(ended: boolean, state: string): boolean {
    return state === "playing" ? false : ended
}

/** mpv keeps a finished file open at its last frame, where Play does nothing: Play there starts the episode again */
const PLAY_AGAIN_SLACK_S = 0.5

export function playsFromStart(paused: boolean, currentTime: number, duration: number): boolean {
    return paused && duration > 0 && currentTime >= duration - PLAY_AGAIN_SLACK_S
}

/** One second of the countdown. "play" when it ran out, null = cancelled/none. */
export function countdownTick(seconds: number | null): { seconds: number | null, play: boolean } {
    if (seconds === null) return { seconds: null, play: false }
    if (seconds <= 1) return { seconds: null, play: true }
    return { seconds: seconds - 1, play: false }
}

/** A sleep timer in minutes, as the time it ends; "episode" stops at the end of the episode. */
export function sleepTimerFrom(choice: number | "episode" | null, now: number): SleepTimer {
    if (choice === null || choice === "episode") return choice
    return now + choice * 60_000
}

export function sleepTimerRemainingMs(timer: SleepTimer, now: number) {
    return typeof timer === "number" ? Math.max(0, timer - now) : null
}

/** A timer that ran out while no player was open: it must not pause the next video the moment it starts */
export function sleepTimerExpired(timer: SleepTimer, now: number) {
    return typeof timer === "number" && timer <= now
}

/** The minutes picked for the running timer (the sleep page marks that option); null once it ran out, was changed or is off. */
export type SleepPick = { until: number, minutes: number }

export function sleepTimerChoice(timer: SleepTimer, pick: SleepPick | null): number | null {
    return pick && typeof timer === "number" && pick.until === timer ? pick.minutes : null
}

/* ── Skip segments (AniSkip or the file's chapters) ─────────────────────── */

export type SkipSegment = { start: number, end: number, label: string }

type AniSkipLike = {
    op?: { interval?: { startTime: number, endTime: number } | null } | null
    ed?: { interval?: { startTime: number, endTime: number } | null } | null
} | undefined | null

/** Opening and ending from AniSkip, clamped to the duration (an opening that starts within 5 s starts at 0). */
export function aniSkipSegments(data: AniSkipLike, duration: number): SkipSegment[] {
    if (duration <= 0 || !data) return []
    const clamp = (t: number) => Math.min(duration, Math.max(0, t))
    const out: SkipSegment[] = []
    const op = data.op?.interval
    if (op) {
        const start = op.startTime > 5 ? clamp(op.startTime) : 0
        const end = clamp(op.endTime)
        if (end > start) out.push({ start, end, label: "Opening" })
    }
    const ed = data.ed?.interval
    if (ed) {
        const start = clamp(ed.startTime)
        const end = clamp(ed.endTime)
        if (end > start) out.push({ start, end, label: "Ending" })
    }
    return out
}

type IntroDbPartLike = { start: number, end: number } | null | undefined

type IntroDbLike = { intro?: IntroDbPartLike, recap?: IntroDbPartLike, outro?: IntroDbPartLike } | undefined | null

/** Intro, recap and outro from IntroDB, clamped to the duration; a part that starts at or past the end is left out. */
export function introDbSegmentsOf(data: IntroDbLike, duration: number): SkipSegment[] {
    if (duration <= 0 || !data) return []
    const out: SkipSegment[] = []
    const parts: [IntroDbPartLike, string][] = [[data.recap, "Recap"], [data.intro, "Opening"], [data.outro, "Ending"]]
    for (const [part, label] of parts) {
        if (!part || !Number.isFinite(part.start) || !Number.isFinite(part.end) || part.start >= duration) continue
        const start = Math.max(0, part.start)
        const end = Math.min(duration, part.end)
        if (end > start) out.push({ start, end, label })
    }
    return out.sort((a, b) => a.start - b.start)
}

/** The primary segments with each extra one that overlaps none of them, in order of start. */
export function mergeSkipSegments(primary: SkipSegment[], extra: SkipSegment[]): SkipSegment[] {
    const added = extra.filter(e => !primary.some(p => e.start < p.end && p.start < e.end))
    return [...primary, ...added].sort((a, b) => a.start - b.start)
}

export function activeSkipSegment(segments: SkipSegment[], position: number) {
    return segments.find(s => position >= s.start && position < s.end) ?? null
}

/* ── Tracks ─────────────────────────────────────────────────────────────── */

/**
 * mpv adds subtitle files one after another on its own thread, each fetched over the network (an online stream brings
 * a dozen), and expo-mpv gives up on a track list read after 3 s with an empty list. A file always has a track, so an
 * empty list is read again (KickAssAnime, menu showed audio and subtitles "Off" while both played).
 */
export const TRACK_LIST_READS = 6

export async function readTrackList<T>(read: () => Promise<T[]>, alive: () => boolean, wait = (ms: number) => new Promise(r => setTimeout(r, ms))) {
    let list: T[] = []
    for (let i = 0; i < TRACK_LIST_READS && alive(); i++) {
        if (i > 0) await wait(1000)
        list = await read().catch(() => [])
        if (list.length > 0) break
    }
    return list
}

export type PlayerTrack = { id: number, type: string, lang: string, title: string, isDefault?: boolean, codec?: string, external?: boolean }

/** An entry of mpv's track list as the player keeps it (external = a file added with sub-add/audio-add) */
export function toPlayerTrack(tr: { id: number, type: string, lang?: string | null, title?: string | null, isDefault?: boolean, codec?: string, isExternal?: boolean }): PlayerTrack {
    return { id: tr.id, type: tr.type, lang: tr.lang ?? "", title: tr.title ?? "", isDefault: tr.isDefault, codec: tr.codec, external: tr.isExternal }
}

/** Language lists like "jpn,jp,jap,japanese" (video-core settings), lower case, in order. */
export function languageList(value: string | null | undefined) {
    return (value ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean)
}

function matchesLanguage(track: PlayerTrack, language: string) {
    const lang = track.lang.toLowerCase()
    const title = track.title.toLowerCase()
    return lang === language || (language.length > 3 && title.includes(language))
}

// the language of a code and of a track by its English name, the same for "ja", "jpn" and "ja-JP"
const codeName = (code: string) => trackLanguageName(code, en => en) || code
const englishName = (track: PlayerTrack) => trackLanguage(track)?.en
const titleKey = (track: PlayerTrack) => track.title.trim()

/**
 * The track to start with: the one remembered for this anime first (by language and name, which tells "Signs & Songs" from
 * the full subtitles; older versions stored no name), then its language, then the preferred languages in their order. A language's
 * exact code wins over another writing of it ("ja", "en-US").
 * A remembered "off" or "none" in the preferred list (subtitles) returns -1. Without a match, subtitles fall back like the
 * web player (getDefaultSubtitleTrackNumber): the track flagged default, else the first one – mpv alone would show none for
 * a file without default flags (Tablet: no subtitles on a German-only file). Null = keep mpv's own choice (audio).
 * `blacklist` (the settings' "Subtitle blacklist", lower case): subtitle tracks whose name contains an entry are never
 * picked automatically while another track is left (getDefaultSubtitleTrackNumber).
 */
export function pickTrack(tracks: PlayerTrack[], type: "audio" | "sub", remembered: string | null | undefined, preferred: string[], blacklist: string[] = [], rememberedTitle?: string) {
    let ofType = tracks.filter(t => t.type === type)
    if (type === "sub" && blacklist.length && ofType.length > 1) {
        ofType = ofType.filter(t => !t.title || !blacklist.some(entry => t.title.toLowerCase().includes(entry)))
    }
    if (remembered === "off" && type === "sub") return -1
    if (remembered) {
        const sameCode = (t: PlayerTrack) => t.lang.toLowerCase() === remembered.toLowerCase()
        const sameLanguage = (t: PlayerTrack) => englishName(t) === codeName(remembered)
        const named = tracks.filter(t => t.type === type && titleKey(t) === rememberedTitle)
        // picked by hand under this name, so the blacklist does not count for it
        const picked = named.find(sameCode) ?? named.find(sameLanguage)
        const hit = picked ?? ofType.find(sameCode) ?? ofType.find(sameLanguage)
        if (hit) return hit.id
    }
    for (const language of preferred) {
        if (type === "sub" && language === "none") return -1
        // the list names one language several times ("de,ger,deu,german"): all of its codes before the language's name
        const name = codeName(language)
        for (const code of preferred.filter(other => codeName(other) === name)) {
            const exact = ofType.find(t => matchesLanguage(t, code))
            if (exact) return exact.id
        }
        const hit = ofType.find(t => englishName(t) === name)
        if (hit) return hit.id
    }
    if (type === "sub" && ofType.length) return (ofType.find(t => t.isDefault) ?? ofType[0]).id
    return null
}

/**
 * The server names tracks by their MKV track number (set-audio-track / set-subtitle-track); mpv counts each type from 1
 * in file order. -1 stays "no track". Null = unknown number.
 */
export function mkvNumberToMpvId(tracksOfType: { number: number }[] | null | undefined, number: number) {
    if (number === -1) return -1
    const sorted = (tracksOfType ?? []).map(t => t.number).sort((a, b) => a - b)
    const index = sorted.indexOf(number)
    return index === -1 ? null : index + 1
}

export function mpvIdToMkvNumber(tracksOfType: { number: number }[] | null | undefined, id: number) {
    if (id <= 0) return -1
    const sorted = (tracksOfType ?? []).map(t => t.number).sort((a, b) => a - b)
    return sorted[id - 1] ?? -1
}

/**
 * The value to set mpv's "sid"/"aid" to: the track id, or "no" for no track. Never the number -1: mpv's track options
 * map -1 to "auto" (OPT_TRACKCHOICE: no = -2, auto = -1), which selects the default subtitle again (S22 "Off" kept the
 * English subtitles of an online stream).
 */
export function mpvTrackValue(id: number) {
    return id > 0 ? String(id) : "no"
}

/** Per anime the picked language ("off" for no subtitles) and the track's name; older versions stored the language only */
export type TrackMemory = Record<string, { audio?: string, sub?: string, audioTitle?: string, subTitle?: string }>

/** Remembers the language and name of a picked track for this anime ("off" for no subtitles). */
export function rememberTrack(memory: TrackMemory, mediaId: number, type: "audio" | "sub", track: PlayerTrack | null): TrackMemory {
    const key = String(mediaId)
    const value = track ? track.lang.toLowerCase() : "off"
    if (track && !value) return memory
    const { [`${type}Title` as const]: _, ...rest } = memory[key] ?? {}
    return { ...memory, [key]: { ...rest, [type]: value, ...(track ? { [`${type}Title`]: titleKey(track) } : {}) } }
}

/** A wish language replaces the track remembered for this anime: its name would win over the language (pickTrack). */
export function rememberLanguage(memory: TrackMemory, mediaId: number, type: "audio" | "sub", lang: string): TrackMemory {
    const key = String(mediaId)
    const { [`${type}Title` as const]: _, ...rest } = memory[key] ?? {}
    return { ...memory, [key]: { ...rest, [type]: lang } }
}

/**
 * mpv options that must be set before a file opens. A long ASS line that starts well before the start/seek position
 * (Formattest "lange Zeile vor Sprungziel": 0:00–1:50, resumed at 0:33) stayed invisible: mpv prerolls subtitles only
 * 10 s back (preroll-secs-index). With the index info ffmpeg/mkvmerge write, it reads just the needed clusters, so
 * 90 s costs extra reading only when such a line exists.
 */
export const MPV_OPEN_OPTIONS: [string, string][] = [
    ["demuxer-mkv-subtitle-preroll-secs-index", "90"],
    // the volume boost of the player settings goes up to 300 % (media-core-volume-boost VOLUME_BOOST_MAX)
    ["volume-max", "300"],
    // mpv's own texts on the picture are not used: without this it reads all fonts of the device before the first file
    ["osd-font-provider", "none"],
]

/**
 * What an online stream opens with. Both are set for every other file too, at the values it had before.
 * - cache-pause-initial: expo-mpv's "yes" holds the picture back until 1 s is buffered ahead (cache-pause-wait), also
 *   after a jump. "no" is mpv's own default; cache-pause still stops a stream that runs dry
 * - http_multiple (ffmpeg's hls demuxer): by default it opens the second segment of every playlist before it hands out
 *   the first one. Off, the segments follow each other over the connection that is kept open. mp4 does not know it
 * - protocol_whitelist: a playlist kept as a file (player-stream-address.ts) may name segments on the web only so
 */
export function streamOpenOptions(online: boolean): [string, string][] {
    return [
        ["cache-pause-initial", online ? "no" : "yes"],
        ["demuxer-lavf-o", online ? `http_multiple=0,protocol_whitelist="file,http,https,httpproxy,tcp,tls,crypto,data"` : ""],
    ]
}

/**
 * The mpv option for a stream whose provider wants its own headers (Referer, Origin, User-Agent), used when the stream
 * is played without the server's proxy (core area "streams"). mpv sends these fields with every
 * request of the stream: playlist, keys, segments and subtitle files. `http-header-fields` is a list separated by
 * commas, so a comma inside a value ("(KHTML, like Gecko)") is escaped. undefined = the stream comes through the proxy:
 * nothing is set. {} clears the fields of the stream before.
 */
export function mpvHeaderOptions(headers: Record<string, string> | undefined): [string, string][] {
    if (!headers) return []
    const fields = Object.entries(headers)
        .filter(([name, value]) => !!name.trim() && !/[\r\n]/.test(name + value))
        .map(([name, value]) => `${name.trim()}: ${value}`.replace(/,/g, "\\,"))
    return [["http-header-fields", fields.join(",")]]
}

/**
 * The mpv options a stream's source may set itself, a fixed list: nothing that names a file, a script or a command, and
 * not http-header-fields (the source's headers go through mpvHeaderOptions). Every other option is dropped.
 * - user-agent, referrer: what some hosters check (they only matter when mpv fetches the stream itself)
 * - network-timeout: seconds, for slow hosters
 */
export const MPV_SOURCE_OPTIONS: Readonly<Record<string, (value: string) => boolean>> = {
    "user-agent": value => value.trim() !== "",
    "referrer": value => /^https?:\/\/\S+$/i.test(value),
    "network-timeout": value => /^[0-9]{1,3}$/.test(value),
}

/** The source's mpv options (`mpvOptions` of the played stream) that the list above allows, each name once */
export function sourceMpvOptions(info: unknown): [string, string][] {
    const pairs = info && typeof info === "object" ? (info as { mpvOptions?: unknown }).mpvOptions : undefined
    if (!Array.isArray(pairs)) return []
    const allowed = new Map<string, string>()
    for (const pair of pairs) {
        if (!Array.isArray(pair) || typeof pair[0] !== "string" || typeof pair[1] !== "string") continue
        const [name, value] = pair as [string, string]
        const valid = Object.hasOwn(MPV_SOURCE_OPTIONS, name) ? MPV_SOURCE_OPTIONS[name] : undefined
        if (!valid || value.length > 1024 || /[\u0000-\u001f\u007f]/.test(value) || !valid(value)) continue
        if (!allowed.has(name)) allowed.set(name, value)
    }
    return [...allowed]
}

/**
 * What each option of the list above is when a source does not set it (mpv's own defaults): set with every stream, so
 * the options of one source never stay for the next quality/server in the same mpv view
 */
const MPV_SOURCE_OPTION_DEFAULTS: Readonly<Record<string, string>> = {
    "user-agent": "libmpv",
    "referrer": "",
    "network-timeout": "60",
}

/** Every option of the list: the source's value where it sets one (sourceMpvOptions), else the default */
export function sourceMpvOptionValues(options: readonly [string, string][]): [string, string][] {
    const given = new Map(options)
    return Object.keys(MPV_SOURCE_OPTIONS).map((name): [string, string] => [name, given.get(name) ?? MPV_SOURCE_OPTION_DEFAULTS[name]])
}

/** A stream's separate audio files (`audioTracks`: whole addresses, http or file://), added to mpv when the file opens */
export function sourceAudioFiles(info: unknown): { url: string; language: string }[] {
    const tracks = info && typeof info === "object" ? (info as { audioTracks?: unknown }).audioTracks : undefined
    if (!Array.isArray(tracks)) return []
    return tracks.flatMap(track => {
        if (!track || typeof track !== "object") return []
        const { url, language } = track as { url?: unknown; language?: unknown }
        return typeof url === "string" && /^(https?|file):\/\//i.test(url) ? [{ url, language: typeof language === "string" ? language : "" }] : []
    })
}

/**
 * Holds the extension host while a stream of one of its sources is in use (it may serve the video from its own server)
 * and lets it go when that ends (holdsHostNow): the effect of the player. Any other stream holds nothing, so the host's
 * process is not started for it. Without the host both calls answer 0 and do nothing.
 */
/**
 * Whether the player holds the extension host now: a stream of one of its sources that plays (full or mini player) or
 * stays open in full, paused. A paused mini player or a closed player lets it go, so the host can end after its idle time.
 */
export function holdsHostNow(hostStream: boolean, playing: boolean, mini: boolean): boolean {
    return hostStream && (playing || !mini)
}

export function holdHostWhilePlaying(holds: boolean, hold: () => Promise<number>, release: () => Promise<number>): (() => void) | undefined {
    if (!holds) return undefined
    void hold().catch(() => undefined)
    return () => void release().catch(() => undefined)
}

/**
 * The headers a played file brings (`requestHeaders`, a file of a Nakama host: its token), else {} so that the
 * fields of a stream before are cleared; undefined while nothing plays.
 */
export function streamHeadersOf(info: unknown): Record<string, string> | undefined {
    if (!info || typeof info !== "object") return undefined
    const headers = (info as { requestHeaders?: unknown }).requestHeaders
    if (!headers || typeof headers !== "object") return {}
    return Object.fromEntries(Object.entries(headers).filter((pair): pair is [string, string] => typeof pair[1] === "string"))
}

/* ── Lock screen, notification, headset: next/previous episode ──────────── */

/**
 * The queue for the system media controls (MediaSessionBridge.setQueue): next/previous are offered only while the
 * player has that episode. expo-mpv (patched, native/patches) reads these metadata strings.
 */
export function sessionQueue(hasNext: boolean, hasPrevious: boolean) {
    return { hasNext: hasNext ? "true" : "false", hasPrevious: hasPrevious ? "true" : "false" }
}

/** A press from the media session runs like the bar buttons; a stale press for an episode that is gone does nothing. */
export function remoteEpisode(command: string, hasNext: boolean, hasPrevious: boolean): "next" | "previous" | null {
    if (command === "next") return hasNext ? "next" : null
    if (command === "previous") return hasPrevious ? "previous" : null
    return null
}

/* ── Picture in picture ─────────────────────────────────────────────────── */

export function canEnterPip(isCasting: boolean, hasVideo: boolean) {
    return !isCasting && hasVideo
}

/** Width/height of the PiP window: the video's ratio, kept within 1/2.39 … 2.39 (Android rejects wider ratios). */
export function pipAspectRatio(width: number, height: number) {
    const ratio = width > 0 && height > 0 ? width / height : 16 / 9
    return Math.max(1 / PIP_MAX_RATIO, Math.min(PIP_MAX_RATIO, ratio))
}

/* ── Playback state ─────────────────────────────────────────────────────── */

/**
 * Whether mpv plays, from expo-mpv's onPlaybackStateChange. Its isPlaying can stay false for a playing file: the first
 * "pause" property event arrives before the source is set (isPlaying = hasSource && !pause) and the later file-loaded
 * event does not send the state again (expo-mpv 0.1.27). So "playing"/"paused"/"ended"/"idle" decide; only while
 * loading or buffering the flag counts.
 */
export function isPlayingState(state: string, isPlaying: boolean) {
    if (state === "playing") return true
    if (state === "paused" || state === "ended" || state === "idle") return false
    return isPlaying
}

/* ── Time ───────────────────────────────────────────────────────────────── */

export function formatTime(seconds: number) {
    const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const sec = String(s % 60).padStart(2, "0")
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`
}

/**
 * mpv properties for the settings' picture fit: whole picture, zoomed to fill (crops the edges) or stretched.
 * Applied after the subtitle look (which keeps subtitles on the video, sub-use-margins no): zoomed, the video's bottom
 * lies below the screen, so its subtitles would be cut off; there are no black bars then, so the screen places them.
 */
export function pictureFitProperties(fit: "contain" | "cover" | "fill"): [string, string][] {
    const base: [string, string][] = [["keepaspect", fit === "fill" ? "no" : "yes"], ["panscan", fit === "cover" ? "1.0" : "0.0"]]
    return fit === "cover" ? [...base, ["sub-use-margins", "yes"], ["sub-ass-force-margins", "yes"]] : [...base, ["sub-ass-force-margins", "no"]]
}

/** "Previous"/"Next episode": in the player it plays on, on the page only while something plays there already */
export function stepPlays(fromPage: boolean, active: boolean): boolean {
    return !fromPage || active
}

/**
 * The player's title: the episode's own title, but the core's plain "Episode N" (library, torrent, debrid) in the app's
 * language; without a title "Episode N" of the progress number.
 */
export function playerEpisodeTitle(displayTitle: string | undefined, progressNumber: number | undefined, t: Translate): string {
    if (displayTitle) return episodeTitleText(t, displayTitle).replaceAll("`", "'")
    return progressNumber ? t(`Episode ${progressNumber}`, `Folge ${progressNumber}`) : ""
}
