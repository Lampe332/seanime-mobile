import { Notice } from "@/components/shared/phone-kit"
import { type Translate } from "@/lib/language/app-language"
import { ANDROID_PLAYER_PRESETS, androidPlayerLink, androidPlayerPresetOf } from "@/lib/external-player-link/android-player-presets"
import { PlaybackDownloadedMedia, useCurrentDevicePlaybackSettings, useExternalPlayerLink } from "@/state/playback.atoms"
import { SEEK_STEP_OPTIONS, seekStep, SEEK_BACK_SECONDS, SEEK_FORWARD_SECONDS } from "@/features/player/logic/player-logic"
import { ANIME4K_DEFAULT_MODE, anime4kModeOf, type Anime4kMode } from "@/features/player/logic/player-anime4k"
import { AMBIENT_LIGHT_DEFAULT, ambientLightOf } from "@/features/player/logic/player-ambient"
import { playerAmbientLightAtom, playerAnime4kAtom, playerDecodingAtom, playerSeekBackAtom, playerSeekForwardAtom, playerVideoOutputAtom } from "@/features/player/logic/player.atoms"
import { VIDEO_DECODING_DEFAULT, VIDEO_OUTPUT_DEFAULT, videoDecodingOf, videoOutputOf } from "@/features/player/logic/player-decoding"
import { playerIntroDbSkipAtom } from "@/features/player/logic/introdb"
import { playerAutoNextAtom, playerSettingsAtom } from "@/features/player/logic/video-core.atoms"
import { deviceScreen } from "@/features/player/logic/device-screen"
import {
    CAPTION_BACKGROUND_OPACITIES, CAPTION_FONT_SIZES, CAPTION_LOOK_DEFAULTS, CAPTION_SHADOWS, captionDefaultFontSize, captionLook,
    type MenuOption, optionText, STYLE_COLORS, SUBTITLE_FONT_SIZES, SUBTITLE_LOOK_DEFAULTS, SUBTITLE_OUTLINES, SUBTITLE_SHADOW_OPACITIES,
    SUBTITLE_SHADOWS, subtitleLook, withCaptionLook, withSubtitleLook,
} from "@/features/player/logic/player-menu-logic"
import { sizePercent } from "@/features/player/logic/player-window-layout"
import { Text } from "@/components/ui/text/text"
import { LocalSwitch, SettingsGroup } from "@/features/settings/settings-kit"
import { SelectRow, SwatchRow } from "@/features/settings/settings-choice-rows"
import { TextSettingRow } from "@/features/settings/settings-text-row"
import { useAtom } from "jotai"
import { View } from "react-native"

/** Playback: the player for files, the next episode, the external player (all on this device). */
export function SettingsPlaybackSection({ t }: { t: Translate }) {
    const { downloadedMediaPlayback, setDownloadedMediaPlayback } = useCurrentDevicePlaybackSettings()
    const { externalPlayerLink, setExternalPlayerLink, encodePath, setEncodePath } = useExternalPlayerLink()
    const external = downloadedMediaPlayback === PlaybackDownloadedMedia.ExternalPlayerLink
    const preset = androidPlayerPresetOf(externalPlayerLink)
    // The app's player reads this per-device switch (Auto next in its menu). library.autoPlayNextEpisode is not read
    // here: the two disagreed and episodes went on although the row said off.
    const [autoNext, setAutoNext] = useAtom(playerAutoNextAtom)
    const [introDb, setIntroDb] = useAtom(playerIntroDbSkipAtom)
    // "custom" only marks a link typed below; picking it changes nothing
    const playerApp = preset?.packageName ?? (externalPlayerLink ? "custom" : "none")

    return <>
        <SettingsGroup staysHere title={t("Files on this device", "Dateien auf diesem Gerät")}
            note={t("How episodes from your local library play. Only on this device.", "Womit Folgen aus deiner lokalen Bibliothek abgespielt werden. Nur auf diesem Gerät.")}>
            <SelectRow label={t("Player for files", "Player für Dateien")}
                value={external ? PlaybackDownloadedMedia.ExternalPlayerLink : PlaybackDownloadedMedia.Default}
                defaultValue={PlaybackDownloadedMedia.Default}
                note={external ? t("Opens the episode in another app that you choose below.", "Öffnet die Folge in einer anderen App, die du unten wählst.")
                    : t("Plays in the app with subtitles, progress tracking and skipping.", "Spielt in der App, mit Untertiteln, Fortschritt und Überspringen.")}
                options={[
                    {
                        value: PlaybackDownloadedMedia.Default, label: t("Built-in player", "Eingebauter Player"),
                        note: t("Plays in the app with subtitles, progress tracking and skipping.", "Spielt in der App, mit Untertiteln, Fortschritt und Überspringen."),
                    },
                    {
                        value: PlaybackDownloadedMedia.ExternalPlayerLink, label: t("External player", "Externer Player"),
                        note: t("Opens the episode in another app that you choose below.", "Öffnet die Folge in einer anderen App, die du unten wählst."),
                    },
                ]}
                onChange={value => setDownloadedMediaPlayback(value as PlaybackDownloadedMedia)} />
        </SettingsGroup>

        <SettingsGroup staysHere title={t("External player", "Externer Player")}
            // right under "Player for files": picking "External player" there needs the app chosen here
            note={t("Used for files if you chose it above, and in the episode menu. Only on this device.", "Gilt für Dateien, wenn du ihn oben gewählt hast, und im Folgenmenü. Nur auf diesem Gerät.")}
            notice={external && !externalPlayerLink ? <Notice text={t("Choose a player app first.", "Wähle zuerst eine Player-App.")} /> : undefined}>
            <SelectRow label={t("Player app", "Player-App")} value={playerApp} defaultValue="none"
                note={t("The app has to be installed on this device. For any other app, set its link below.",
                    "Die App muss auf diesem Gerät installiert sein. Für eine andere App trägst du unten ihren Link ein.")}
                options={[
                    { value: "none", label: t("None", "Keine"), note: t("Episodes only open in the app's own player.", "Folgen öffnen sich nur im Player der App.") },
                    ...ANDROID_PLAYER_PRESETS.map(item => ({ value: item.packageName, label: item.name })),
                    ...(playerApp === "custom" ? [{
                        value: "custom", label: t("Own link", "Eigener Link"),
                        note: t("The link set below.", "Der unten eingetragene Link."),
                    }] : []),
                ]}
                onChange={value => {
                    if (value === "custom") return
                    setExternalPlayerLink(value === "none" ? "" : androidPlayerLink(value))
                }} />
            <TextSettingRow label={t("Player link", "Player-Link")} value={externalPlayerLink} empty={t("Not set", "Nicht gesetzt")}
                display={value => androidPlayerPresetOf(value)?.name ?? value} placeholder="intent://{url}#Intent;…;end"
                note={t("For another app: its link scheme with {url} for the stream, e.g. outplayer://{url}.",
                    "Für eine andere App: ihr Link-Schema mit {url} für den Stream, z. B. outplayer://{url}.")}
                onApply={value => setExternalPlayerLink(value.trim())} />
            <LocalSwitch label={t("Encode the file path", "Dateipfad kodieren")} checked={encodePath} onCheckedChange={setEncodePath}
                defaultChecked={false}
                note={t("Library files only. Helps with special characters in file names.", "Nur Bibliotheksdateien. Hilft bei Sonderzeichen in Dateinamen.")} />
        </SettingsGroup>

        <SettingsGroup title={t("Next episode", "Nächste Folge")}>
            <LocalSwitch label={t("Play the next episode automatically", "Nächste Folge automatisch abspielen")} checked={autoNext} onCheckedChange={setAutoNext}
                defaultChecked
                note={t("Starts 5 seconds after an episode ends. Same switch as Auto next in the player menu.",
                    "Startet 5 Sekunden nach dem Ende einer Folge. Derselbe Schalter wie „Nächste Folge automatisch“ im Player-Menü.")} />
        </SettingsGroup>

        <SettingsGroup title={t("Skipping", "Überspringen")}>
            <LocalSwitch label={t("Skip times from IntroDB", "Zeiten zum Überspringen von IntroDB")} checked={introDb} onCheckedChange={setIntroDb}
                defaultChecked
                note={t("IntroDB (introdb.app) is a shared list of intro and outro times. The app asks it when AniSkip has none and sends the show's IMDb number, season and episode.",
                    "IntroDB (introdb.app) ist eine gemeinsame Liste von Intro- und Outro-Zeiten. Die App fragt dort nach, wenn AniSkip nichts hat, und sendet dabei IMDb-Nummer, Staffel und Folge.")} />
        </SettingsGroup>

        <CaptionStyleGroup t={t} />

        <SubtitleStyleGroup t={t} />

        <Anime4kGroup t={t} />

        <SeekGroup t={t} />
    </>
}

/** The seek steps of the app's player: centre buttons and double taps (player-logic SEEK_STEP_OPTIONS), only on this device. */
/** Anime4K upscaling of the built-in player (player-anime4k.ts), only on this device; applies when an episode opens */
function Anime4kGroup({ t }: { t: Translate }) {
    const [stored, setMode] = useAtom(playerAnime4kAtom)
    const mode = anime4kModeOf(stored)
    const [storedDecoding, setDecoding] = useAtom(playerDecodingAtom)
    const decoding = videoDecodingOf(storedDecoding)
    const [storedOutput, setOutput] = useAtom(playerVideoOutputAtom)
    const [storedLight, setLight] = useAtom(playerAmbientLightAtom)
    const notes: Record<Anime4kMode, string> = {
        off: t("Plays the video as it is.", "Spielt das Video unverändert."),
        fast: t("Light shaders. Sharper lines, a little more battery.", "Leichte Shader. Schärfere Linien, braucht etwas mehr Akku."),
        quality: t("Heavier shaders for a fast phone. Uses clearly more battery.", "Schwerere Shader für ein schnelles Handy. Braucht deutlich mehr Akku."),
    }
    return <SettingsGroup title={t("Picture", "Bild")}
        note={t("Applies to the next episode you open. Only on this device.", "Gilt ab der nächsten Folge, die du öffnest. Nur auf diesem Gerät.")}>
        <SelectRow label={t("Anime4K upscaling", "Anime4K-Hochskalierung")} value={mode} defaultValue={ANIME4K_DEFAULT_MODE}
            note={t("Higher levels use more battery and can stutter.", "Höhere Stufen brauchen mehr Akku und können ruckeln.")}
            options={[
                { value: "off", label: t("Off", "Aus"), note: notes.off },
                { value: "fast", label: t("Fast", "Schnell"), note: notes.fast },
                { value: "quality", label: t("Quality", "Qualität"), note: notes.quality },
            ]}
            onChange={value => setMode(anime4kModeOf(value))} />
        <SelectRow label={t("Video decoding", "Video-Dekodierung")} value={decoding} defaultValue={VIDEO_DECODING_DEFAULT}
            note={t("If the picture stays black or shows colored blocks, try Compatible.", "Bleibt das Bild schwarz oder zeigt es bunte Blöcke, wähle Kompatibel.")}
            options={[
                { value: "auto", label: t("Automatic", "Automatisch"), note: t("Hardware decoding, picked for this phone.", "Hardware-Dekodierung, passend zu diesem Handy gewählt.") },
                { value: "compatible", label: t("Compatible", "Kompatibel"), note: t("Hardware decoding with an extra copy step. Works on more phones, a little more battery.", "Hardware-Dekodierung mit zusätzlichem Kopierschritt. Läuft auf mehr Handys, braucht etwas mehr Akku.") },
                { value: "software", label: t("Software", "Software"), note: t("No hardware decoder. Most compatible, uses clearly more battery.", "Ohne Hardware-Decoder. Läuft auf den meisten Handys, braucht deutlich mehr Akku.") },
            ]}
            onChange={value => setDecoding(videoDecodingOf(value))} />
        <SelectRow label={t("Video output", "Videoausgabe")} value={videoOutputOf(storedOutput)} defaultValue={VIDEO_OUTPUT_DEFAULT}
            note={t("If the picture stays black with every kind of decoding, try Simple, then New renderer.", "Bleibt das Bild mit jeder Dekodierung schwarz, wähle Einfach, dann Neuer Renderer.")}
            options={[
                { value: "standard", label: t("Standard", "Standard"), note: t("Right for almost every phone.", "Passt für fast jedes Handy.") },
                { value: "simple", label: t("Simple", "Einfach"), note: t("Draws the video straight to the screen. Anime4K upscaling has no effect.", "Zeichnet das Video direkt auf den Bildschirm. Anime4K-Hochskalierung wirkt dann nicht.") },
                { value: "next", label: t("New renderer", "Neuer Renderer"), note: t("Draws the video with mpv's newer renderer. Can use more battery.", "Zeichnet das Video mit dem neueren Renderer von mpv. Kann mehr Akku brauchen.") },
            ]}
            onChange={value => setOutput(videoOutputOf(value))} />
        <SelectRow label={t("Ambient light", "Umgebungslicht")} value={ambientLightOf(storedLight)} defaultValue={AMBIENT_LIGHT_DEFAULT}
            note={t("In fullscreen the bars around the video glow in its colors. Soft is dim and slow, Vivid is bright and moves with the video. Uses more battery, Vivid the most.", "Im Vollbild leuchten die Balken um das Video in seinen Farben. Sanft ist gedämpft und langsam, Kräftig ist hell und geht mit dem Video mit. Braucht mehr Akku, Kräftig am meisten.")}
            options={[
                { value: "off", label: t("Off", "Aus"), note: t("The bars stay black.", "Die Balken bleiben schwarz.") },
                { value: "soft", label: t("Soft", "Sanft"), note: t("A calm, dim glow that changes slowly.", "Ein ruhiger, gedämpfter Schein, der sich langsam ändert.") },
                { value: "vivid", label: t("Vivid", "Kräftig"), note: t("A strong glow that follows the video quickly.", "Ein starker Schein, der dem Video schnell folgt.") },
            ]}
            onChange={value => setLight(ambientLightOf(value))} />
    </SettingsGroup>
}

function SeekGroup({ t }: { t: Translate }) {
    const [back, setBack] = useAtom(playerSeekBackAtom)
    const [forward, setForward] = useAtom(playerSeekForwardAtom)
    const options = SEEK_STEP_OPTIONS.map(seconds => ({ value: String(seconds), label: `${seconds} s` }))
    return <SettingsGroup title={t("Seeking", "Spulen")}
        note={t("For the buttons next to Play and for double taps in the player.",
            "Für die Tasten neben Abspielen und für Doppeltipps im Player.")}>
        <SelectRow label={t("Back", "Zurück")} value={String(seekStep(back, SEEK_BACK_SECONDS))} options={options}
            note={t("How far one tap jumps back.", "Wie weit ein Tipp zurückspringt.")}
            defaultValue={String(SEEK_BACK_SECONDS)} onChange={value => setBack(Number(value))} />
        <SelectRow label={t("Forward", "Vor")} value={String(seekStep(forward, SEEK_FORWARD_SECONDS))} options={options}
            note={t("How far one tap jumps ahead.", "Wie weit ein Tipp vorspringt.")}
            defaultValue={String(SEEK_FORWARD_SECONDS)} onChange={value => setForward(Number(value))} />
    </SettingsGroup>
}

/** Number options of the player menu as SelectRow options (values as text) */
function numberOptions(options: MenuOption<number>[], t: Translate) {
    return options.map(option => ({ value: String(option.value), label: optionText(option, t) }))
}

function colorOptions(t: Translate) {
    return STYLE_COLORS.map(option => ({ value: option.value, color: option.value, label: optionText(option, t) }))
}

/**
 * One line of subtitle over a dark frame (the video) in the look chosen below. Not to scale: the player sizes subtitles
 * to the video's height; here the steps only grow alike.
 */
function SubtitlePreview({ t, fontSize, color, bold, background, shadow, shadowColor }: {
    t: Translate
    fontSize: number
    color: string
    bold: boolean
    background?: { color: string, opacity: number }
    shadow: number
    shadowColor: string
}) {
    return (
        <View accessible accessibilityLabel={t("Preview", "Vorschau")} className="h-28 items-center justify-end bg-[#16161a] px-4 pb-4">
            <View className="rounded px-1.5">
                {!!background?.opacity && <View pointerEvents="none" className="absolute inset-0 rounded"
                    style={{ backgroundColor: background.color, opacity: background.opacity }} />}
                <Text numberOfLines={1} style={{
                    color, fontSize, fontWeight: bold ? "700" : "400",
                    textShadowColor: shadowColor, textShadowOffset: { width: shadow, height: shadow }, textShadowRadius: shadow ? 2 : 0,
                }}>
                    {t("This is how subtitles look.", "So sehen Untertitel aus.")}
                </Text>
            </View>
        </View>
    )
}

/**
 * The look of plain subtitles (SRT, WebVTT): the player menu's "Caption style" (player-menu-logic captionLook) with the
 * same stored values, so a change here shows in the player and the other way round. The size follows the screen until
 * one is chosen (captionDefaultFontSize).
 */
function CaptionStyleGroup({ t }: { t: Translate }) {
    const [settings, setSettings] = useAtom(playerSettingsAtom)
    const cap = captionLook(settings)
    const set = (patch: Parameters<typeof withCaptionLook>[1]) => setSettings(withCaptionLook(settings, patch))
    const d = CAPTION_LOOK_DEFAULTS
    const colors = colorOptions(t)
    // the player stores steps of ten percent, which have no name of their own here
    const sizes = CAPTION_FONT_SIZES.some(option => option.value === cap.fontSize) ? CAPTION_FONT_SIZES
        : [...CAPTION_FONT_SIZES, { value: cap.fontSize, label: `${sizePercent(settings, null, deviceScreen())} %` }].sort((a, b) => a.value - b.value)
    return <SettingsGroup title={t("Subtitles", "Untertitel")}
        note={t("For plain subtitles like SRT and WebVTT. The same settings are in the player under Subtitles & audio. Only on this device.",
            "Für einfache Untertitel wie SRT und WebVTT. Dieselben Einstellungen stehen im Player unter „Untertitel & Ton“. Nur auf diesem Gerät.")}>
        <SubtitlePreview t={t} fontSize={Math.round(cap.fontSize * 3)} color={cap.textColor} bold={cap.bold}
            background={{ color: cap.backgroundColor, opacity: cap.backgroundOpacity }} shadow={cap.textShadow / 4} shadowColor={cap.textShadowColor} />
        <SelectRow label={t("Font size", "Schriftgröße")} value={String(cap.fontSize)} options={numberOptions(sizes, t)}
            defaultValue={String(captionDefaultFontSize(deviceScreen()))} onChange={value => set({ fontSize: Number(value) })} />
        <SwatchRow label={t("Text color", "Textfarbe")} value={cap.textColor} options={colors} defaultValue={d.textColor}
            onChange={textColor => set({ textColor })} />
        <SelectRow label={t("Background opacity", "Hintergrunddeckkraft")} value={String(cap.backgroundOpacity)}
            options={numberOptions(CAPTION_BACKGROUND_OPACITIES, t)} defaultValue={String(d.backgroundOpacity)}
            onChange={value => set({ backgroundOpacity: Number(value) })} />
        <SwatchRow label={t("Background color", "Hintergrundfarbe")} value={cap.backgroundColor} options={colors} defaultValue={d.backgroundColor}
            onChange={backgroundColor => set({ backgroundColor })} />
        <SelectRow label={t("Text shadow", "Textschatten")} value={String(cap.textShadow)} options={numberOptions(CAPTION_SHADOWS, t)}
            defaultValue={String(d.textShadow)} onChange={value => set({ textShadow: Number(value) })} />
        <SwatchRow label={t("Shadow color", "Schattenfarbe")} value={cap.textShadowColor} options={colors} defaultValue={d.textShadowColor}
            onChange={textShadowColor => set({ textShadowColor })} />
        <LocalSwitch label={t("Bold", "Fett")} checked={cap.bold} defaultChecked={d.bold} onCheckedChange={bold => set({ bold })} />
    </SettingsGroup>
}

/** The player menu's "Subtitle styles" for ASS/SSA tracks (player-menu-logic subtitleLook), the same stored values */
function SubtitleStyleGroup({ t }: { t: Translate }) {
    const [settings, setSettings] = useAtom(playerSettingsAtom)
    const sub = subtitleLook(settings)
    const set = (patch: Parameters<typeof withSubtitleLook>[1]) => setSettings(withSubtitleLook(settings, patch))
    const d = SUBTITLE_LOOK_DEFAULTS
    const colors = colorOptions(t)
    const enabled = sub.enabled
    return <SettingsGroup title={t("ASS subtitles", "ASS-Untertitel")}
        note={t("The same settings are in the player under Subtitles & audio. Only on this device.", "Dieselben Einstellungen stehen im Player unter „Untertitel & Ton“. Nur auf diesem Gerät.")}>
        <LocalSwitch label={t("Own style for ASS subtitles", "Eigener Stil für ASS-Untertitel")} checked={enabled} defaultChecked={d.enabled}
            note={t("ASS/SSA tracks with several styles keep their own look.", "ASS/SSA-Spuren mit mehreren Stilen behalten ihr eigenes Aussehen.")}
            onCheckedChange={value => set({ enabled: value })} />
        {enabled && <>
            <SubtitlePreview t={t} fontSize={Math.round(sub.fontSize / 3)} color={sub.primaryColor} bold={sub.bold}
                shadow={sub.outline} shadowColor={sub.outlineColor} />
            <SelectRow label={t("Font size", "Schriftgröße")} value={String(sub.fontSize)} options={numberOptions(SUBTITLE_FONT_SIZES, t)}
                defaultValue={String(d.fontSize)} onChange={value => set({ fontSize: Number(value) })} />
            <SwatchRow label={t("Text color", "Textfarbe")} value={sub.primaryColor} options={colors} defaultValue={d.primaryColor}
                onChange={primaryColor => set({ primaryColor })} />
            <SelectRow label={t("Outline width", "Konturbreite")} value={String(sub.outline)} options={numberOptions(SUBTITLE_OUTLINES, t)}
                defaultValue={String(d.outline)} onChange={value => set({ outline: Number(value) })} />
            <SwatchRow label={t("Outline color", "Konturfarbe")} value={sub.outlineColor} options={colors} defaultValue={d.outlineColor}
                onChange={outlineColor => set({ outlineColor })} />
            <SelectRow label={t("Shadow depth", "Schattentiefe")} value={String(sub.shadow)} options={numberOptions(SUBTITLE_SHADOWS, t)}
                defaultValue={String(d.shadow)} onChange={value => set({ shadow: Number(value) })} />
            <SelectRow label={t("Shadow opacity", "Schattendeckkraft")} value={String(sub.backColorOpacity)}
                options={numberOptions(SUBTITLE_SHADOW_OPACITIES, t)} defaultValue={String(d.backColorOpacity)}
                onChange={value => set({ backColorOpacity: Number(value) })} />
            <SwatchRow label={t("Shadow color", "Schattenfarbe")} value={sub.backColor} options={colors} defaultValue={d.backColor}
                onChange={backColor => set({ backColor })} />
            <LocalSwitch label={t("Bold", "Fett")} checked={sub.bold} defaultChecked={d.bold} onCheckedChange={bold => set({ bold })} />
        </>}
    </SettingsGroup>
}
