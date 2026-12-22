/** Decides which new episodes to announce and when to look again (AiringPolicy.kt). Pure, so it can be unit tested. */

/** An anime's next episode as AniList lists it; airingAt in epoch seconds. */
export type AiringNext = { mediaId: number, title: string, episode: number, airingAt: number }

/** media id → last announced episode */
export type Announced = Record<number, number>

/**
 * Episodes from the last check that have aired by now and were not announced yet.
 * Episodes older than maxAgeSeconds (the phone was off for days) are not announced any more.
 */
export function aired(previous: AiringNext[], announced: Announced, now: number, maxAgeSeconds: number = 2 * 86_400): AiringNext[] {
    return previous.filter(it => it.airingAt <= now && it.airingAt > now - maxAgeSeconds && (announced[it.mediaId] ?? 0) < it.episode)
}

/** A listed date this far ahead is a new one, not a small correction of the date that just passed */
const POSTPONED_SECONDS = 3600

/** Whether AniList now lists the episode (or an earlier one) at a later date: it has not aired, the date known before was moved */
export function postponed(item: AiringNext, fresh: AiringNext[], now: number): boolean {
    return fresh.some(it => it.mediaId === item.mediaId && it.episode <= item.episode && it.airingAt > now)
}

/** The announcements that still count: one made at a date that was moved afterwards does not, so the real date is planned */
export function withoutPostponed(announced: Announced, fresh: AiringNext[], now: number): Announced {
    const out = { ...announced }
    for (const it of fresh) {
        if (it.airingAt > now + POSTPONED_SECONDS && (out[it.mediaId] ?? 0) >= it.episode) out[it.mediaId] = it.episode - 1
    }
    return out
}

/** When to check again: a few minutes after the next episode airs, at the latest after maxWaitSeconds. */
export function nextCheck(upcoming: AiringNext[], now: number, delaySeconds: number = 300, maxWaitSeconds: number = 6 * 3600): number {
    const latest = now + maxWaitSeconds
    const future = upcoming.filter(it => it.airingAt > now).map(it => it.airingAt + delaySeconds)
    const soonest = future.length ? Math.min(...future) : latest
    return Math.min(soonest, latest)
}

/** A few minutes after the episode aired, like the old app's check after the alarm (AiringNotifier.kt). */
export const ANNOUNCE_DELAY_SECONDS = 300

/**
 * Whether Android already showed the planned announcement of an aired episode. A check inside the delay (the forced one at
 * app start) cancels every planned announcement, so one whose time has not come yet must be posted by that check instead.
 */
export function shownByAndroid(item: AiringNext, scheduled: Announced, now: number, delaySeconds: number = ANNOUNCE_DELAY_SECONDS): boolean {
    return scheduled[item.mediaId] === item.episode && now >= item.airingAt + delaySeconds
}

/**
 * The announcements to plan: upcoming episodes (not aired + delay yet) that were not announced. AniList can still list a
 * just-aired episode as the next one; that one is either still ahead (planned once, under the same id) or past, then the
 * previous check had planned it and it counts as announced.
 */
export function toSchedule(fresh: AiringNext[], announced: Announced, now: number, delaySeconds: number = ANNOUNCE_DELAY_SECONDS): AiringNext[] {
    return fresh.filter(it => it.airingAt + delaySeconds > now && (announced[it.mediaId] ?? 0) < it.episode)
}
