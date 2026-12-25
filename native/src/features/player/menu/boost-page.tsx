import { boostLabel } from "../logic/player-menu-logic"
import { useTr } from "@/lib/language/app-language"
import { playerStoredVolumeBoostAtom } from "@/features/player/logic/video-core.atoms"
import { useAtom } from "jotai"
import type { MenuPageProps } from "./menu-props"
import { Page, Choices, OptionRow } from "./menu-rows"

const VOLUME_BOOSTS = [1, 1.25, 1.5, 2, 2.5, 3]

export function BoostPage({ back, close, wide }: MenuPageProps) {
    const t = useTr()
    const [boost, setBoost] = useAtom(playerStoredVolumeBoostAtom)
    return (
        <Page title={t("Volume boost", "Lautstärke-Boost")} onBack={back} onClose={close}>
            <Choices wide={wide}>
                {VOLUME_BOOSTS.map(b => <OptionRow key={b} checked={b === boost} label={boostLabel(b, t)} onPress={() => setBoost(b)} />)}
            </Choices>
        </Page>
    )
}
