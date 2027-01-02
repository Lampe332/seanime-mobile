/*
 * The next episode's source is asked for while the current one plays, so its start only has to load the video. The core
 * keeps such an answer for ten minutes (SOURCES_KEEP_MS), so it is asked for when the episode is about to end, and
 * before that when the viewer opens the controls: then the next episode may be a tap away.
 */
import { SOURCES_KEEP_MS } from "@/core/streams/onlinestream"

/** The answer has to live until the episode is over */
const BEFORE_END_SECONDS = 9 * 60
/** How long the stream plays before another request may take its bandwidth */
export const STEADY_SECONDS = 20
/** An answer asked for this long ago is gone for certain, its request took some time too */
const ASK_AGAIN_MS = SOURCES_KEEP_MS + 30_000
/** Without a length from AniList */
const USUAL_MINUTES = 24

/** `from`: where the stream started or was last moved to; `last`: the latest place; `askedAt`: when the source was asked for (ms) */
export type AheadWatch = { key: string, from: number, last: number, askedAt: number | null }

/** From which second of the episode on the next one is worth asking for */
export function aheadFrom(minutes: number | undefined): number {
    const seconds = (minutes || USUAL_MINUTES) * 60
    return Math.max(seconds / 2, seconds - BEFORE_END_SECONDS)
}

/** The watch after one time report of the player; `due`: ask now and set `askedAt`. `controls`: they are on screen */
export function watchAhead(before: AheadWatch | null, { key, seconds, minutes, controls, now }: {
    key: string, seconds: number, minutes: number | undefined, controls: boolean, now: number,
}): { watch: AheadWatch, due: boolean } {
    const known = before?.key === key ? before : { key, from: seconds, last: seconds, askedAt: null }
    const moved = seconds < known.last || seconds - known.last > STEADY_SECONDS / 2
    const watch = { ...known, from: moved ? seconds : known.from, last: seconds }
    const kept = watch.askedAt !== null && now - watch.askedAt < ASK_AGAIN_MS
    return { watch, due: !kept && (controls || seconds >= aheadFrom(minutes)) && seconds - watch.from >= STEADY_SECONDS }
}

/** Sends one request at a time and swallows its failure: nobody waits for it. False when one is still on its way */
export function createAheadLine(): (send: () => Promise<unknown>) => boolean {
    let busy = false
    return send => {
        if (busy) return false
        busy = true
        void send().catch(() => undefined).finally(() => {
            busy = false
        })
        return true
    }
}
