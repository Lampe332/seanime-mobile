import { fitLabel } from "../logic/player-menu-logic"
import { useTr } from "@/lib/language/app-language"
import { playerVideoFitAtom, type VideoCoreFit } from "@/features/player/logic/video-core.atoms"
import { useAtom } from "jotai"
import type { MenuPageProps } from "./menu-props"
import { Page, Choices, OptionRow } from "./menu-rows"

const FITS: VideoCoreFit[] = ["contain", "cover", "fill"]

export function FitPage({ back, close, wide }: MenuPageProps) {
    const t = useTr()
    const [fit, setFit] = useAtom(playerVideoFitAtom)
    return (
        <Page title={t("Picture", "Bildformat")} onBack={back} onClose={close}>
            <Choices wide={wide}>{FITS.map(f => <OptionRow key={f} checked={f === fit} label={fitLabel(f, t)} onPress={() => setFit(f)} />)}</Choices>
        </Page>
    )
}
