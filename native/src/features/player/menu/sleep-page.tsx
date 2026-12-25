import { sleepTimerChoice, sleepTimerFrom } from "../logic/player-logic"
import { useTr } from "@/lib/language/app-language"
import { playerSleepTimerAtom } from "@/features/player/logic/video-core.atoms"
import { useAtom } from "jotai"
import { playerSleepPickAtom } from "../logic/player.atoms"
import type { MenuPageProps } from "./menu-props"
import { Page, Para, Choices, OptionRow } from "./menu-rows"

const SLEEP_MINUTES = [15, 30, 45, 60, 90]

export function SleepPage({ back, close, wide }: MenuPageProps) {
    const t = useTr()
    const [sleepTimer, setSleepTimer] = useAtom(playerSleepTimerAtom)
    const [sleepPick, setSleepPick] = useAtom(playerSleepPickAtom)
    return (
        <Page title={t("Sleep timer", "Sleep-Timer")} onBack={back} onClose={close}>
            <Para className="mx-3 mb-2">{t("Pauses playback after the chosen time.", "Pausiert die Wiedergabe nach der gewählten Zeit.")}</Para>
            <Choices wide={wide}>
                <OptionRow checked={sleepTimer === null} label={t("Off", "Aus")} onPress={() => setSleepTimer(null)} />
                {SLEEP_MINUTES.map(m => <OptionRow key={m} checked={sleepTimerChoice(sleepTimer, sleepPick) === m} label={`${m} min`} onPress={() => {
                    const until = sleepTimerFrom(m, Date.now()) as number
                    setSleepTimer(until)
                    setSleepPick({ until, minutes: m })
                }} />)}
                <OptionRow checked={sleepTimer === "episode"} label={t("End of episode", "Ende der Folge")} onPress={() => setSleepTimer("episode")} />
            </Choices>
        </Page>
    )
}
