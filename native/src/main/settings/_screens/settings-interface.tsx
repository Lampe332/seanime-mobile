import { type Translate } from "@/lib/app-language"
import {
    chooseLayoutPresetAtom, glassLevelAtom, type GlassLevel, isPartAvailable, layoutPresetAtom, type LayoutPreset,
    motionSettingAtom, type MotionSetting, setUiPartAtom, type UiPart, uiPartsAtom,
} from "@/lib/theme/ui-settings"
import { thisDeviceGlassLevel } from "@/lib/theme/use-ui-settings"
import { InfoRow, SelectRow, SettingsGroup } from "@/main/settings/_components/settings-kit"
import { useAtom, useAtomValue, useSetAtom } from "jotai"

/*
 * Settings → UI (4.6.0 plan, package 1): the layout kit, Liquid Glass and the animations, all only on this device.
 * LayoutGroups is also Appearance's "Layout" tab (settings-ui.tsx): one component, two ways in.
 */
export function SettingsInterfaceSection({ t }: { t: Translate }) {
    return <>
        <LayoutGroups t={t} />
        <GlassGroup t={t} />
        <MotionGroup t={t} />
    </>
}

/** The preset and the 14 parts; changing one part makes the preset Custom */
export function LayoutGroups({ t }: { t: Translate }) {
    const preset = useAtomValue(layoutPresetAtom)
    const choosePreset = useSetAtom(chooseLayoutPresetAtom)
    return <>
        <SettingsGroup title={t("Layout", "Layout")}
            note={t("Pick the look of each part. Changing one part makes the style Custom. The New parts arrive step by step with the next updates.",
                "Wähle das Aussehen jedes Teils. Änderst du ein Teil, wird der Stil zu Eigene. Die neuen Teile kommen Schritt für Schritt mit den nächsten Updates.")}>
            <SelectRow label={t("Style", "Stil")} value={preset} defaultValue="classic"
                note={t("Only on this device.", "Nur auf diesem Gerät.")}
                options={[
                    { value: "classic", label: t("Classic", "Klassisch"), note: t("Every part as you know it.", "Jedes Teil wie gewohnt.") },
                    { value: "new", label: t("New", "Neu"), note: t("Every part in the new look.", "Jedes Teil im neuen Aussehen.") },
                    { value: "custom", label: t("Custom", "Eigene"), note: t("Your own mix of parts.", "Deine eigene Mischung.") },
                ]}
                onChange={value => choosePreset(value as LayoutPreset)} />
        </SettingsGroup>
        <SettingsGroup title={t("Parts", "Teile")}>
            <PartRow t={t} part="navigation-bar" label={t("Navigation bar", "Navigationsleiste")} />
            <PartRow t={t} part="headers" label={t("Page headers", "Kopfzeilen")} />
            <PartRow t={t} part="home-header" label={t("Home header", "Home-Kopf")} />
            <PartRow t={t} part="home-rows" label={t("Home rows", "Home-Reihen")} />
            <PartRow t={t} part="cards" label={t("Cards and cover badges", "Karten und Cover-Schilder")} />
            <PartRow t={t} part="anime-header" label={t("Anime page header", "Kopf der Anime-Seite")} />
            <PartRow t={t} part="episode-list" label={t("Episode list", "Episodenliste")} />
            <PartRow t={t} part="lists" label={t("Lists page", "Listen-Seite")} />
            <PartRow t={t} part="discover" label={t("Discover page", "Entdecken-Seite")} />
            <PartRow t={t} part="downloads" label={t("Downloads page", "Downloads-Seite")} />
            <PartRow t={t} part="more" label={t("More menu", "Mehr-Menü")} />
            <PartRow t={t} part="player-controls" label={t("Player controls", "Player-Bedienung")} />
            <PartRow t={t} part="accent" label={t("Accent use", "Akzent-Einsatz")} />
            <PartRow t={t} part="cover-color" label={t("Color from the cover", "Farbe aus dem Cover")}
                note={t("Needs the Home header or the anime page header on New.", "Braucht den Home-Kopf oder den Kopf der Anime-Seite auf Neu.")} />
        </SettingsGroup>
    </>
}

/** One part, Classic or New; a part that needs another one is greyed out until that one is New */
function PartRow({ t, part, label, note }: { t: Translate, part: UiPart, label: string, note?: string }) {
    const parts = useAtomValue(uiPartsAtom)
    const setPart = useSetAtom(setUiPartAtom)
    const available = isPartAvailable(part, parts)
    return <SelectRow label={label} note={note} value={available ? parts[part] : "classic"} defaultValue="classic" disabled={!available}
        options={[{ value: "classic", label: t("Classic", "Klassisch") }, { value: "new", label: t("New", "Neu") }]}
        onChange={value => setPart(part, value === "new" ? "new" : "classic")} />
}

/** Liquid Glass; a stored setting whose effect comes in package 2 */
function GlassGroup({ t }: { t: Translate }) {
    const [glass, setGlass] = useAtom(glassLevelAtom)
    const levels: Record<Exclude<GlassLevel, "off">, string> = {
        a: t("Tinted (all devices)", "Getönt (alle Geräte)"),
        b: t("Blur (Android 12 and newer)", "Unschärfe (ab Android 12)"),
        c: t("Liquid (Android 13 and newer)", "Flüssig (ab Android 13)"),
    }
    return <SettingsGroup title={t("Liquid Glass", "Liquid Glass")}>
        <SelectRow label={t("Glass", "Glas")} value={glass} defaultValue="off"
            note={t("See-through glass on bars, sheets and cards. A device that cannot show a level uses the next lower one. Only on this device.",
                "Durchscheinendes Glas auf Leisten, Blättern und Karten. Kann ein Gerät eine Stufe nicht, nimmt es die nächst kleinere. Nur auf diesem Gerät.")}
            options={[
                { value: "off", label: t("Off", "Aus") },
                { value: "a", label: levels.a },
                { value: "b", label: levels.b },
                { value: "c", label: levels.c },
            ]}
            onChange={value => setGlass(value as GlassLevel)} />
        <InfoRow label={t("Best level on this device", "Beste Stufe auf diesem Gerät")} value={levels[thisDeviceGlassLevel()]} />
    </SettingsGroup>
}

/** How the app moves; read through useMotionMode (ui-settings.ts) */
function MotionGroup({ t }: { t: Translate }) {
    const [motion, setMotion] = useAtom(motionSettingAtom)
    return <SettingsGroup title={t("Motion", "Bewegung")}>
        <SelectRow label={t("Animations", "Animationen")} value={motion} defaultValue="auto"
            note={t("The system setting to reduce motion always comes first. Only on this device.",
                "Die Systemeinstellung für weniger Bewegung hat immer Vorrang. Nur auf diesem Gerät.")}
            options={[
                { value: "auto", label: t("Auto", "Automatisch"), note: t("Liquid with glass on, else Standard.", "Flüssig mit Glas, sonst Standard.") },
                { value: "liquid", label: t("Liquid", "Flüssig") },
                { value: "standard", label: t("Standard", "Standard") },
                { value: "reduced", label: t("Reduced", "Reduziert") },
            ]}
            onChange={value => setMotion(value as MotionSetting)} />
    </SettingsGroup>
}
