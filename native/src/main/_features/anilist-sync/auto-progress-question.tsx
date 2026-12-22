// geschrieben nach: main/_features/external-player/external-player-watched-prompt.tsx (Blatt mit zwei Knöpfen) und der Entscheidung vom 22.12.2026

import { useUpdateAnimeEntryProgress } from "@/api/hooks/anime_entries.hooks"
import { Button } from "@/components/ui/button/button"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import type { UnsavedEpisode } from "@/core/playback/progress-question"
import { useTr } from "@/lib/app-language"
import { noteAutoProgressDecided, watchUnsavedEpisodes } from "@/lib/auto-progress-question"
import { player_offlineItemAtom } from "@/main/_features/player/player.atoms"
import { useSaveSetting } from "@/main/settings/_components/settings-kit"
import { useAtomValue } from "jotai"
import React from "react"

/*
 * Asked once per device, after an episode watched to its end while "Update progress automatically" is off: yes turns the
 * switch on and saves this episode, no (or closing the sheet) leaves it off, and the question never comes back.
 */
export function AutoProgressQuestion() {
    const t = useTr()
    const [episode, setEpisode] = React.useState<UnsavedEpisode | null>(null)
    const [open, setOpen] = React.useState(false)
    // a downloaded episode is told when it ends, and the next one may start right away: the question waits for the player
    const playing = useAtomValue(player_offlineItemAtom) !== null
    const saveSetting = useSaveSetting()
    const { mutate: updateProgress } = useUpdateAnimeEntryProgress(episode?.mediaId, episode?.episodeNumber ?? 0, false)

    React.useEffect(() => watchUnsavedEpisodes(unsaved => {
        setEpisode(unsaved)
        setOpen(true)
    }), [])

    const no = () => {
        noteAutoProgressDecided()
        setOpen(false)
    }
    const yes = async () => {
        setOpen(false)
        // a switch that could not be saved says so itself, and the question comes back with the next episode
        if (!episode || !await saveSetting("library.autoUpdateProgress", true)) return
        // `raise`: never sets the list back when it is further than this device knows (core/anilist/changes.ts)
        const watched = { mediaId: episode.mediaId, episodeNumber: episode.episodeNumber, totalEpisodes: episode.totalEpisodes, raise: true }
        updateProgress(watched, {
            onSuccess: () => toast.success(t("Marked as watched", "Als gesehen markiert")),
        })
    }

    const list = episode?.service === "mal" ? "MyAnimeList" : "AniList"
    return (
        <Sheet title={t("Save watched episodes automatically?", "Gesehene Folgen automatisch eintragen?")} open={open && !playing} onOpenChange={next => !next && open && !playing && no()}
            footer={<>
                <Button intent="secondary" wrapperClassName="flex-1" onPress={no}>{t("No", "Nein")}</Button>
                <Button intent="primary" wrapperClassName="flex-1" onPress={() => void yes()}>{t("Yes", "Ja")}</Button>
            </>}>
            <Text className="text-[15px] leading-[23px] text-sm-text-muted">
                {t(`Episode ${episode?.episodeNumber ?? ""} is not on ${list} yet, because this is turned off. With Yes, this episode and the ones you finish from now on are saved there. You can change it in Settings.`,
                    `Folge ${episode?.episodeNumber ?? ""} steht noch nicht bei ${list}, weil das ausgeschaltet ist. Mit Ja werden diese und alle Folgen, die du ab jetzt zu Ende schaust, dort eingetragen. Ändern kannst du das in den Einstellungen.`)}
            </Text>
        </Sheet>
    )
}
