import { type Translate } from "@/lib/app-language"
import {
    chooseLayoutPresetAtom, glassLevelAtom, type GlassLevel, isPartAvailable, layoutPresetAtom, type LayoutPreset,
    entryBannerAtom, motionSettingAtom, type MotionSetting, partsBaseline, setUiPartAtom, styleChoices, type UiPart, uiPartsAtom,
} from "@/lib/theme/ui-settings"
import { useRouter } from "@/lib/navigation"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { __anime_hiddenEntryViewsAtom, getEntryTabSettings } from "@/main/entry/_lib/anime-entry-view"
import { thisDeviceGlassLevel } from "@/lib/theme/use-ui-settings"
import { InfoRow, LinkRow, LocalSwitch, SelectRow, SettingsGroup } from "@/main/settings/_components/settings-kit"
import { usePageFocus } from "@/main/settings/_components/settings-page"
import { UiLivePreview } from "@/main/settings/_components/ui-live-preview"
import { useAtom, useAtomValue, useSetAtom } from "jotai"

/*
 * Settings → UI (4.6.0 plan, package 1): the layout kit, Liquid Glass and the animations, all only on this device.
 * R19 (V9): Appearance only links here, so every setting has one place. The anime page's banner and tabs (were in the
 * page's More sheet, V11) apply to every anime page and live here too.
 */
export function SettingsInterfaceSection({ t, previewColumn = false }: { t: Translate, previewColumn?: boolean }) {
    const pageFocus = usePageFocus()?.focus
    return <>
        {/* R22: the live preview of the real pages; on a wide tablet it stands in its own column beside the area (settings-phone.tsx) */}
        {!previewColumn && <UiLivePreview t={t} focus={pageFocus} />}
        <LayoutGroups t={t} />
        <AnimePageGroup t={t} />
        <GlassGroup t={t} />
        <MotionGroup t={t} />
    </>
}

/** The preset and the 14 parts; changing one part makes the preset Custom */
export function LayoutGroups({ t }: { t: Translate }) {
    const preset = useAtomValue(layoutPresetAtom)
    const choosePreset = useSetAtom(chooseLayoutPresetAtom)
    // V23: Custom is a state (parts differ), never a segment to tap; then the row opens the sheet with Classic and New
    const { custom } = styleChoices(preset)
    return <>
        <SettingsGroup title={t("Layout", "Layout")}
            note={t("Pick the look of each part. Changing one part makes the style Custom.",
                "Wähle das Aussehen jedes Teils. Änderst du ein Teil, wird der Stil zu Eigene.")}>
            <SelectRow label={t("Style", "Stil")} value={preset}
                note={t("Only on this device.", "Nur auf diesem Gerät.")}
                options={[
                    { value: "classic", label: t("Classic", "Klassisch"), note: t("Every part as you know it.", "Jedes Teil wie gewohnt.") },
                    { value: "new", label: t("New", "Neu"), note: t("Every part in the new look.", "Jedes Teil im neuen Aussehen.") },
                    ...(custom ? [{ value: "custom", label: t("Custom (parts differ)", "Eigene (Teile weichen ab)"),
                        note: t("Pick Classic or New to set every part at once.", "Wähle Klassisch oder Neu, um alle Teile auf einmal zu setzen.") }] : []),
                ]}
                onChange={value => { if (value !== "custom") choosePreset(value as LayoutPreset) }} />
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
            <PartRow t={t} part="player-controls" label={t("Player controls", "Player-Bedienung")}
                note={t("No New look yet.", "Noch kein neues Aussehen.")} />
            <PartRow t={t} part="accent" label={t("Accent use", "Akzent-Einsatz")} />
            <PartRow t={t} part="cover-color" label={t("Color from the cover", "Farbe aus dem Cover")}
                note={t("Needs the Home header or the anime page header on New.", "Braucht den Home-Kopf oder den Kopf der Anime-Seite auf Neu.")} />
        </SettingsGroup>
    </>
}

/** One part, Classic or New; a part that needs another one is greyed out until that one is New, one without a New look always */
function PartRow({ t, part, label, note }: { t: Translate, part: UiPart, label: string, note?: string }) {
    const parts = useAtomValue(uiPartsAtom)
    const preset = useAtomValue(layoutPresetAtom)
    const setPart = useSetAtom(setUiPartAtom)
    const available = isPartAvailable(part, parts)
    // PL5 4: "Changed" against the style, not against Classic (Style New marked every New part); a greyed part never
    const value = available ? parts[part] : "classic"
    return <SelectRow label={label} note={note} value={value} defaultValue={available ? partsBaseline(preset, parts) : value} disabled={!available}
        options={[{ value: "classic", label: t("Classic", "Klassisch") }, { value: "new", label: t("New", "Neu") }]}
        onChange={value => setPart(part, value === "new" ? "new" : "classic")} />
}

/** Liquid Glass; a stored setting whose effect comes in package 2 */
function GlassGroup({ t }: { t: Translate }) {
    const [glass, setGlass] = useAtom(glassLevelAtom)
    const levels: Record<Exclude<GlassLevel, "off">, string> = {
        a: t("Tinted", "Getönt"),
        b: t("Blur", "Unschärfe"),
        c: t("Liquid", "Flüssig"),
    }
    // R19 (8): short values keep the note full width; what a level needs stands in the sheet
    return <SettingsGroup title={t("Liquid Glass", "Liquid Glass")}>
        <SelectRow label={t("Glass", "Glas")} value={glass} defaultValue="off"
            note={t("See-through glass on bars, sheets and cards. A device that cannot show a level uses the next lower one. Only on this device.",
                "Durchscheinendes Glas auf Leisten, Blättern und Karten. Kann ein Gerät eine Stufe nicht, nimmt es die nächst kleinere. Nur auf diesem Gerät.")}
            options={[
                { value: "off", label: t("Off", "Aus") },
                { value: "a", label: levels.a, note: t("All devices", "Alle Geräte") },
                { value: "b", label: levels.b, note: t("Android 12 and newer", "Ab Android 12") },
                { value: "c", label: levels.c, note: t("Android 13 and newer", "Ab Android 13") },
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

/** R19: the banner (Nick) and the tabs (V11, were in the page's More sheet) of every anime page on this device */
function AnimePageGroup({ t }: { t: Translate }) {
    const router = useRouter()
    const [banner, setBanner] = useAtom(entryBannerAtom)
    const [hiddenViews, setHiddenViews] = useAtom(__anime_hiddenEntryViewsAtom)
    const tabs = getEntryTabSettings(t, useServerStatus())
    return <SettingsGroup title={t("Anime page", "Anime-Seite")}
        note={t("For every anime page on this device. The library tab always stays.", "Für jede Anime-Seite auf diesem Gerät. Der Bibliothek-Tab bleibt immer.")}>
        <LocalSwitch label={t("Banner on anime page", "Banner auf der Anime-Seite")} checked={banner} onCheckedChange={setBanner} defaultChecked
            note={t("The picture behind the head of anime and manga pages with the New page header. Off keeps a calm background.",
                "Das Bild hinter dem Kopf von Anime- und Manga-Seiten mit dem neuen Kopf. Aus lässt einen ruhigen Hintergrund.")} />
        {tabs.map(tab => tab.on
            ? <LocalSwitch key={tab.view} label={tab.label} checked={!hiddenViews.includes(tab.view)}
                onCheckedChange={shown => setHiddenViews(list => shown ? list.filter(v => v !== tab.view) : [...list, tab.view])} />
            : <LinkRow key={tab.view} label={tab.label} note={t("Off in the settings. Tap to turn it on.", "In den Einstellungen aus. Tippen zum Einschalten.")}
                onPress={() => router.push(`/settings?tab=${tab.settingsTab}`)} />)}
    </SettingsGroup>
}
