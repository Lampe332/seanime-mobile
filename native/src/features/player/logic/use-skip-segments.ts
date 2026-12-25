import type { PlaybackInfo } from "@/api/types"
import { useTr } from "@/lib/language/app-language"
import { getSkipChapters } from "@/features/player/logic/media-core-chapters"
import { mediaCorePreferencesAtom } from "@/features/player/logic/media-core-preferences"
import { useSkipData } from "@/features/player/logic/aniskip"
import { useIntroDbSkip } from "@/features/player/logic/introdb"
import { highlightOpeningsAtom } from "@/features/player/logic/video-core.atoms"
import { useAtomValue } from "jotai"
import React from "react"
import { createPlayerTimeStore, usePlayerTime } from "./player-time"
import { timeBarPieces } from "./player-menu-logic"
import { activeSkipSegment, aniSkipSegments, introDbSegmentsOf, mergeSkipSegments, type SkipSegment } from "./player-logic"

/** The skippable parts: the file's chapters, else AniSkip, then IntroDB where AniSkip has nothing */
export function useSkipSegments({ info, duration, skipData, introDbData, timeStore, playbackId, autoSkip, skippedRef, seekTo, flash }: {
    info: PlaybackInfo | null
    duration: number
    skipData: ReturnType<typeof useSkipData>["data"]
    introDbData: ReturnType<typeof useIntroDbSkip>["data"]
    timeStore: ReturnType<typeof createPlayerTimeStore>
    playbackId?: string
    autoSkip: boolean
    skippedRef: React.RefObject<Set<number>>
    seekTo: (time: number) => void
    flash: (text: string, ms: number) => void
}) {
    const t = useTr()
    const preferences = useAtomValue(mediaCorePreferencesAtom)
    const segments = React.useMemo<SkipSegment[]>(() => {
        const chapters = info?.mkvMetadata?.chapters ?? []
        if (chapters.length && duration > 1) {
            const list = chapters.slice().sort((a, b) => a.start - b.start).map((c, i, all) => ({
                label: c.text || null,
                start: c.start,
                end: c.end || all[i + 1]?.start || duration,
            }))
            return getSkipChapters(list, preferences.skipPatterns).map(c => ({ start: c.start, end: c.end, label: c.label ?? "Chapter" }))
        }
        const extra = introDbSegmentsOf(introDbData, duration)
            .map(s => (s.label === "Recap" ? { ...s, label: t("Recap", "Rückblick") } : s))
        return mergeSkipSegments(aniSkipSegments(skipData, duration), extra)
    }, [info?.mkvMetadata?.chapters, duration, skipData, introDbData, preferences.skipPatterns, t])
    // the time bar in chapters, openings/endings in amber while "Mark skippable parts" is on
    const highlightSkips = useAtomValue(highlightOpeningsAtom)
    const barPieces = React.useMemo(() => timeBarPieces(duration, (info?.mkvMetadata?.chapters ?? []).map(c => c.start), segments),
        [duration, info?.mkvMetadata?.chapters, segments])
    const skipSegment = usePlayerTime(timeStore, time => activeSkipSegment(segments, time.position))
    // the silent reset of a new episode reaches the time's readers after the commit
    React.useLayoutEffect(() => timeStore.notify(), [playbackId, timeStore])

    React.useEffect(() => {
        if (!skipSegment || !autoSkip || skippedRef.current.has(skipSegment.start)) return
        skippedRef.current.add(skipSegment.start)
        seekTo(skipSegment.end)
        flash(t(`Skipped ${skipSegment.label}`, `${skipSegment.label} übersprungen`), 1000)
    }, [skipSegment, autoSkip, seekTo, flash, t, skippedRef])

    return { highlightSkips, barPieces, skipSegment }
}
