import type { ExtensionInfo, BrokenExtension } from "@/api/types"
import { useExtensionUserConfig, useSaveExtensionUserConfig } from "@/api/hooks/extensions.hooks"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { SelectField } from "@/components/ui/select/select"
import { Sheet } from "@/components/ui/sheet/sheet"
import { SwitchRow } from "@/components/ui/switch/switch"
import { Muted, Text } from "@/components/ui/text/text"
import { type Translate } from "@/lib/language/app-language"
import { accentInput } from "@/lib/theme/tokens"
import { useThemeColors } from "@/lib/theme/appearance"
import { useDiscardGuard } from "@/features/settings/settings-confirm"
import React from "react"
import { ActivityIndicator, TextInput, View } from "react-native"
import { userConfigChanged, userConfigReloaded, userConfigValues } from "./logic/extensions-screen"


/** The extension's preferences: text, switch and select fields, saved together. */
export function ExtensionPreferencesSheet({ t, open, onOpenChange, extension, userConfigError }: {
    t: Translate
    open: boolean
    onOpenChange: (open: boolean) => void
    extension: ExtensionInfo
    userConfigError?: BrokenExtension
}) {
    const colors = useThemeColors()
    const { data, isLoading, isError, refetch } = useExtensionUserConfig(extension.id)
    const { mutate: save, isPending } = useSaveExtensionUserConfig()
    // Per extension: the form starts from what this extension saved, never from another one's typed values
    const [values, setValues] = React.useState<Record<string, string>>({})
    const [loaded, setLoaded] = React.useState<{ id: string, data: typeof data }>()
    if (data && loaded?.data !== data) {
        setLoaded({ id: extension.id, data })
        // just saved: what was typed while saving stays
        const before = loaded?.id === extension.id ? loaded.data?.savedUserConfig?.values : undefined
        setValues(prev => loaded?.id === extension.id ? userConfigReloaded(before, data.savedUserConfig?.values, prev) : { ...data.savedUserConfig?.values })
    }
    const setValue = (name: string, value: string) => setValues(prev => ({ ...prev, [name]: value }))
    const guard = useDiscardGuard(!!data && userConfigChanged(data.userConfig?.fields, data.savedUserConfig?.values, values), () => {
        setValues({ ...data?.savedUserConfig?.values })
        onOpenChange(false)
    })
    const defaultNote = (value?: string) => value ? `${t("Default", "Standard")}: ${value}` : undefined

    return (<>
        <Sheet dense open={open} onOpenChange={next => next ? onOpenChange(true) : guard.requestClose()} title={t("Settings", "Einstellungen")}
            description={`${extension.name} · ${t("Change the settings of this extension here.", "Hier änderst du die Einstellungen dieser Erweiterung.")}`}
            footer={data ? <Button size="lg" wrapperClassName="flex-1" loading={isPending} onPress={() => save({
                id: extension.id, version: data.userConfig?.version || 0, values: userConfigValues(data.userConfig?.fields, values),
            })}>{t("Save", "Speichern")}</Button> : undefined}>
            {isLoading ? <ActivityIndicator color={colors.smAccent} />
                : isError || !data ? <Notice text={t("The settings could not be loaded.", "Die Einstellungen konnten nicht geladen werden.")}>
                <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void refetch()} />
            </Notice>
                    : <>
                        {!!userConfigError && (
                            <View className="rounded-surface bg-sm-surface-raised px-4 py-3">
                                <Text className="text-sm leading-[21px] text-sm-warning">{userConfigError.reason.includes("user config is missing")
                                    ? t("Fill in the required settings.", "Fülle die nötigen Einstellungen aus.") : userConfigError.reason}</Text>
                            </View>
                        )}
                        {data.userConfig?.fields?.map(field => {
                            if (field.type === "switch") return (
                                <View key={field.name} className="overflow-hidden rounded-surface">
                                    <SwitchRow label={field.label} description={defaultNote(field.default && (field.default === "true" ? t("On", "An") : t("Off", "Aus")))}
                                        checked={values[field.name] ? values[field.name] === "true" : field.default === "true"}
                                        onCheckedChange={checked => setValue(field.name, checked ? "true" : "false")} />
                                </View>
                            )
                            if (field.type === "select" && field.options) return (
                                <View key={field.name} className="gap-1">
                                    <SelectField label={field.label} placeholder={field.label} value={values[field.name] || field.default}
                                        onValueChange={value => setValue(field.name, value)} options={field.options} />
                                    {!!field.default && <Muted>{defaultNote(field.options.find(o => o.value === field.default)?.label ?? "N/A")}</Muted>}
                                </View>
                            )
                            if (field.type === "text") return (
                                <View key={field.name} className="gap-1.5">
                                    <Text className="text-[13px] font-semibold text-sm-text-muted">{field.label}</Text>
                                    <TextInput {...accentInput} value={values[field.name] ?? field.default ?? ""} onChangeText={value => setValue(field.name, value)} accessibilityLabel={field.label}
                                        autoCapitalize="none" autoCorrect={false} placeholderTextColor={colors.smTextSubtle}
                                        className="min-h-12 rounded-surface bg-sm-surface-raised px-4 font-sans text-[15px] text-sm-text" />
                                    {/* the field can be emptied while typing; saved empty, it takes the default (userConfigValues) */}
                                    {!!field.default && <Muted>{defaultNote(field.default)}</Muted>}
                                </View>
                            )
                            return null
                        })}
                    </>}
        </Sheet>
        {guard.question}
    </>)
}
