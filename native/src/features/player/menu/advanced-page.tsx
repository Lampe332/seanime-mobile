import {
    TRANSLATE_LANGUAGES,
    translateLanguageLabel,
    TRANSLATE_PROVIDERS,
    translateModelValue,
    translateProviderChanges,
    translateSettings,
} from "../logic/player-menu-logic"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { accentInput } from "@/lib/theme/tokens"
import { useThemeColors } from "@/lib/theme/appearance"
import { getSkipPatternError } from "@/features/player/logic/media-core-chapters"
import { mediaCorePreferencesAtom } from "@/features/player/logic/media-core-preferences"
import { highlightOpeningsAtom, playerSettingsAtom } from "@/features/player/logic/video-core.atoms"
import { useAtom } from "jotai"
import React from "react"
import { Pressable, TextInput, View } from "react-native"
import { WINDOW_GAP } from "../logic/player-window-layout"
import { usePatchSetting } from "@/api/hooks/settings.hooks"
import { useServerStatus } from "@/state/use-server-status"
import type { MenuPageProps } from "./menu-props"
import { Page, CARD, Group, SwitchRow, Para, PageLabel, Chips } from "./menu-rows"

/** Everything rarely needed on one page, without further pages behind it */
export function AdvancedPage({ onTranslateSettings, back, close }: MenuPageProps) {
    const t = useTr()
    const [highlight, setHighlight] = useAtom(highlightOpeningsAtom)
    const [settings, setSettings] = useAtom(playerSettingsAtom)
    const [preferences, setPreferences] = useAtom(mediaCorePreferencesAtom)
    return (
        <Page title={t("Advanced", "Erweitert")} onBack={back} onClose={close}>
            <View className={CARD}><Group>
                <SwitchRow label={t("Mark skippable parts on the seek bar", "Überspringbare Stellen auf der Zeitleiste markieren")} checked={highlight} onChange={setHighlight} />
                <TextField
                    label={t("Skip patterns", "Muster zum Überspringen")}
                    help={t("Regular expressions for extra chapters to skip, separated by commas. Upper and lower case don't matter. Opening and ending rules stay active.",
                        "Reguläre Ausdrücke für weitere Kapitel, die übersprungen werden, mit Kommas getrennt. Groß- und Kleinschreibung ist egal. Die Regeln für Opening und Ending bleiben aktiv.")}
                    placeholder="^Intro$,^Outro$,^Preview$"
                    value={preferences.skipPatterns}
                    validate={getSkipPatternError}
                    onApply={value => setPreferences(current => ({ ...current, skipPatterns: value.trim() }))}
                />
                <TextField
                    label={t("Ignored subtitles", "Ignorierte Untertitel")}
                    help={t("Subtitle tracks with these names are not chosen automatically. Separate names with commas.",
                        "Untertitelspuren mit diesen Namen werden nicht automatisch gewählt. Trenne die Namen mit Kommas.")}
                    placeholder="signs & songs,signs/songs"
                    value={settings.preferredSubtitleBlacklist}
                    onApply={value => setSettings({ ...settings, preferredSubtitleBlacklist: value })}
                />
            </Group></View>
            <TranslateCard onTranslateSettings={onTranslateSettings} />
        </Page>
    )
}

/** Subtitle translation lives in the server settings. */
function TranslateCard({ onTranslateSettings }: Pick<MenuPageProps, "onTranslateSettings">) {
    const t = useTr()
    const mediaPlayer = useServerStatus()?.settings?.mediaPlayer
    const translate = translateSettings(mediaPlayer)
    const { mutate: patchSetting } = usePatchSetting()
    // one PATCH per value, each after the previous one, so every request sees the one before and other settings stay untouched
    const patchMediaPlayer = (changes: [string, string | boolean][], onDone?: () => void): void => {
        const [change, ...rest] = changes
        if (!change) return onDone?.()
        onTranslateSettings?.()
        patchSetting({ path: `mediaPlayer.${change[0]}`, value: change[1] }, { onSuccess: () => patchMediaPlayer(rest, onDone) })
    }

    if (!mediaPlayer) return null
    return (
        <View className={cn(CARD, "pb-2")} style={{ marginTop: WINDOW_GAP }}>
            <SwitchRow label={t("Translate subtitles", "Untertitel übersetzen")} checked={translate.enabled}
                onChange={value => patchMediaPlayer([["vcTranslate", value]])} />
            <Para className="mx-3 mb-1">{t("Automatically translates subtitle tracks into the chosen language.", "Übersetzt Untertitelspuren automatisch in die gewählte Sprache.")}</Para>
            <PageLabel>{t("Service", "Dienst")}</PageLabel>
            <Chips label={t("Service", "Dienst")} options={TRANSLATE_PROVIDERS} value={translate.provider}
                onChange={provider => patchMediaPlayer(translateProviderChanges(provider, mediaPlayer))} />
            {translate.provider === "deepl" && <Para className="mx-3 pt-2">{t("DeepL does not support all target languages.", "DeepL unterstützt nicht alle Zielsprachen.")}</Para>}
            {translate.provider === "openai-compatible" && (
                <TextField
                    label={t("Address", "Adresse")}
                    help={t("Address of an OpenAI-compatible service ending in /v1, for example LM Studio or Ollama.", "Adresse eines OpenAI-kompatiblen Dienstes mit /v1 am Ende, zum Beispiel LM Studio oder Ollama.")}
                    placeholder="http://localhost:1234/v1"
                    value={translate.baseUrl}
                    onApply={value => patchMediaPlayer([["vcTranslateBaseUrl", value]])}
                />
            )}
            {translate.usesOpenAI && (
                <TextField
                    label={t("Model", "Modell")}
                    help={t("Name of the model that translates.", "Name des Modells, das übersetzt.")}
                    placeholder={translate.provider === "openai-compatible" ? "local-model" : "gpt-4o-mini"}
                    value={translate.model}
                    onApply={value => patchMediaPlayer([["vcTranslateModel", translateModelValue(translate.provider, value)]])}
                />
            )}
            {translate.provider !== "google" && (
                <TextField
                    secret
                    key={translate.provider}
                    label={`${t("API key", "API-Schlüssel")} · ${translate.hasKey ? t("Set", "Gesetzt") : t("Not set", "Nicht gesetzt")}`}
                    help={translate.provider === "openai-compatible"
                        ? t("Optional for local services. Stored in the app.", "Für lokale Dienste optional. Wird in der App gespeichert.")
                        : t("Stored in the app.", "Wird in der App gespeichert.")}
                    placeholder={t("Enter your API key", "API-Schlüssel eingeben")}
                    value={translate.apiKey}
                    onApply={value => patchMediaPlayer([["vcTranslateApiKey", value]])}
                />
            )}
            <PageLabel>{t("Target language", "Zielsprache")}</PageLabel>
            <Chips label={t("Target language", "Zielsprache")} value={translate.target}
                options={TRANSLATE_LANGUAGES.map(({ value }) => ({ value, label: translateLanguageLabel(value, t) }))}
                onChange={target => patchMediaPlayer([["vcTranslateTargetLanguage", target]])} />
        </View>
    )
}

/** A text setting on its page: edits a draft, written only on Apply; Cancel brings the stored value back */
function TextField({ label, help, placeholder, value, validate, onApply, secret }: {
    /** a key: dots instead of letters */
    secret?: boolean
    label: string
    help: string
    placeholder: string
    value: string
    validate?: (value: string) => string
    onApply: (value: string) => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    const [draft, setDraft] = React.useState(value)
    const [editing, setEditing] = React.useState(false)
    // the stored value changed (the server answered): the field shows it, unless something is being typed
    const [known, setKnown] = React.useState(value)
    if (known !== value) {
        setKnown(value)
        if (!editing) setDraft(value)
    }
    const error = editing ? validate?.(draft) || "" : ""
    const apply = () => {
        if (error || !editing) return
        setEditing(false)
        onApply(draft)
    }
    return (
        <View className="mx-3 my-3">
            <Text className="text-[15px] font-medium">{label}</Text>
            <Para className="mt-0.5">{help}</Para>
            <TextInput {...accentInput}
                value={draft}
                onChangeText={text => {
                    setDraft(text)
                    setEditing(true)
                }}
                placeholder={placeholder}
                placeholderTextColor={colors.smTextSubtle}
                accessibilityLabel={label}
                secureTextEntry={secret}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={apply}
                className="mt-2 min-h-12 rounded-surface-sm bg-sm-surface-control px-3 py-2 font-sans text-base text-sm-text"
                style={{ borderWidth: 1, borderColor: error ? "rgb(248, 113, 113)" : colors.smLineStrong }}
            />
            {!!error && <Text accessibilityRole="alert" className="mt-1.5 text-sm" style={{ color: "rgb(252, 165, 165)" }}>{error}</Text>}
            {editing && (
                <View className="mt-2 flex-row flex-wrap gap-2">
                    <Pressable accessibilityRole="button" className="min-h-12 flex-1 items-center justify-center rounded-lg bg-sm-surface-control active:opacity-60"
                        onPress={() => {
                            setDraft(value)
                            setEditing(false)
                        }}
                        style={{ minWidth: 128 }}>
                        <Text className="font-medium">{t("Cancel", "Abbrechen")}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" disabled={!!error} onPress={apply}
                        className="min-h-12 flex-1 items-center justify-center rounded-lg bg-brand-500 active:bg-brand-600" style={{ minWidth: 128, opacity: error ? 0.5 : 1 }}>
                        <Text className="font-medium text-white">{t("Apply", "Übernehmen")}</Text>
                    </Pressable>
                </View>
            )}
        </View>
    )
}
