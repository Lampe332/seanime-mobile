// geschrieben nach: src/main/extensions/_screens/extensions-phone-sheets.tsx (ExtensionPreferencesSheet)
// The settings of an installed extension, source by source, in the form of the extension preferences sheet.
import { Notice } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { SelectField } from "@/components/ui/select/select"
import { Sheet } from "@/components/ui/sheet/sheet"
import { SwitchRow } from "@/components/ui/switch/switch"
import { Muted, Text } from "@/components/ui/text/text"
import type { Translate } from "@/lib/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { accentInput } from "@/lib/theme/tokens"
import { useQueryClient } from "@tanstack/react-query"
import React from "react"
import { AccessibilityInfo, ActivityIndicator, TextInput, View } from "react-native"

import type { HostPreference, PreferenceValue } from "../core/settings"
import { HOST_ENDPOINTS as E } from "../endpoints"
import { useHostSettings, useSetHostSetting } from "../hooks"
import { changedPreferences, preferenceKey, preferenceValues, summaryOf } from "./section-logic"

export function HostPreferencesSheet({ t, pkg, name, onClose }: { t: Translate; pkg: string; name: string; onClose: () => void }) {
    const colors = useThemeColors()
    const queryClient = useQueryClient()
    const { data, isLoading, isError, error } = useHostSettings(pkg)
    // 400 = the host says this extension has no settings screen; that is no load error
    const unsupported = (error as { response?: { status?: number } } | null)?.response?.status === 400
    const write = useSetHostSetting(pkg)
    // the form starts from what the host sent for this extension
    const [values, setValues] = React.useState<Record<string, PreferenceValue>>({})
    const [loaded, setLoaded] = React.useState<typeof data>()
    if (data && loaded !== data) {
        setLoaded(data)
        setValues(preferenceValues(data))
    }
    const [saving, setSaving] = React.useState(false)
    const [failed, setFailed] = React.useState(false)
    const hasAny = !!data?.some(source => source.preferences.length || source.error)
    const canSave = !!data?.some(source => source.preferences.length)

    const save = async () => {
        if (!data) return
        setSaving(true)
        setFailed(false)
        let saved = true
        // one after another: the host runs one call at a time
        for (const change of changedPreferences(data, values)) {
            try {
                await write.mutateAsync(change)
            } catch {
                saved = false
            }
        }
        await queryClient.invalidateQueries({ queryKey: [E.GetHostSettings.key, pkg] })
        setSaving(false)
        if (!saved) {
            setFailed(true)
            return
        }
        AccessibilityInfo.announceForAccessibility(t("The settings are saved", "Die Einstellungen sind gespeichert"))
        onClose()
    }

    return (
        <Sheet dense open onOpenChange={next => !next && onClose()} title={t("Preferences", "Einstellungen")}
            description={`${name} · ${t("You can edit the preferences for this extension here.", "Hier änderst du die Einstellungen dieser Erweiterung.")}`}
            footer={data && canSave ? <Button size="lg" wrapperClassName="flex-1" loading={saving} onPress={() => void save()}>{t("Save", "Speichern")}</Button> : undefined}>
            {isLoading ? <ActivityIndicator color={colors.smAccent} />
                : unsupported ? <Notice text={t("This extension has no settings.", "Diese Erweiterung hat keine Einstellungen.")} />
                : isError || !data ? <Notice text={t("The preferences could not be loaded.", "Die Einstellungen konnten nicht geladen werden.")} />
                    : !hasAny ? <Notice text={t("This extension has no settings.", "Diese Erweiterung hat keine Einstellungen.")} />
                        : <>
                            {failed && (
                                <View className="rounded-surface bg-sm-surface-raised px-4 py-3">
                                    <Text accessibilityLiveRegion="polite" className="text-sm leading-[21px] text-sm-warning">
                                        {t("Not every setting was saved. Try again.", "Nicht jede Einstellung wurde gespeichert. Versuch es noch mal.")}
                                    </Text>
                                </View>
                            )}
                            {data.map(source => (
                                <View key={source.sourceId} className="gap-3">
                                    {data.length > 1 && <Text accessibilityRole="header" className="text-[13px] font-semibold text-sm-text-muted">{source.name}</Text>}
                                    {source.error
                                        ? <Notice text={t("The settings of this source could not be loaded.", "Die Einstellungen dieser Quelle konnten nicht geladen werden.")} />
                                        : source.preferences.map(pref => {
                                            const id = preferenceKey(source.sourceId, pref.key)
                                            return <PreferenceField key={id} pref={pref} value={values[id] ?? pref.value}
                                                onChange={value => setValues(prev => ({ ...prev, [id]: value }))} />
                                        })}
                                </View>
                            ))}
                        </>}
        </Sheet>
    )
}

function PreferenceField({ pref, value, onChange }: { pref: HostPreference; value: PreferenceValue; onChange: (value: PreferenceValue) => void }) {
    const colors = useThemeColors()
    const summary = summaryOf(pref, value)
    const entries = (pref.entries ?? []).map((label, at) => ({ label, value: pref.entryValues?.[at] ?? label }))
    if (pref.type === "switch" || pref.type === "check") return (
        <View className="gap-1">
            <SwitchRow label={pref.title} description={summary} checked={value === true} onCheckedChange={onChange} />
        </View>
    )
    if (pref.type === "list") return (
        <View className="gap-1">
            <SelectField label={pref.title} placeholder={pref.title} value={typeof value === "string" ? value : ""} onValueChange={onChange} options={entries} />
            {!!summary && <Muted>{summary}</Muted>}
        </View>
    )
    if (pref.type === "text") return (
        <View className="gap-1.5">
            <Text className="text-[13px] font-semibold text-sm-text-muted">{pref.title}</Text>
            <TextInput {...accentInput} value={typeof value === "string" ? value : ""} onChangeText={onChange} accessibilityLabel={pref.title}
                autoCapitalize="none" autoCorrect={false} placeholderTextColor={colors.smTextSubtle}
                className="min-h-12 rounded-surface bg-sm-surface-raised px-4 font-sans text-[15px] text-sm-text" />
            {!!summary && <Muted>{summary}</Muted>}
        </View>
    )
    const chosen = Array.isArray(value) ? value : []
    return (
        <View className="gap-1.5">
            <Text className="text-[13px] font-semibold text-sm-text-muted">{pref.title}</Text>
            {!!summary && <Muted>{summary}</Muted>}
            {entries.map(entry => (
                <SwitchRow key={entry.value} label={entry.label} checked={chosen.includes(entry.value)}
                    onCheckedChange={on => onChange(on ? [...chosen, entry.value] : chosen.filter(item => item !== entry.value))} />
            ))}
        </View>
    )
}
