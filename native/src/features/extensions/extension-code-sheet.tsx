import type { ExtensionInfo } from "@/api/types"
import { useExtensionCode, useUpdateExtensionCode } from "@/api/hooks/extensions.hooks"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { type Translate } from "@/lib/language/app-language"
import { accentInput } from "@/lib/theme/tokens"
import { useThemeColors } from "@/lib/theme/appearance"
import { useDiscardGuard } from "@/features/settings/settings-confirm"
import { MONO } from "@/features/extensions/extension-sheet-parts"
import React from "react"
import { ActivityIndicator, TextInput, View } from "react-native"
import { lineDiff, normalizeDiffCode } from "./logic/extensions-screen"


/** Lines shown at once in the code sheet; long payloads load in steps so the sheet opens without a stall */
const CODE_PAGE_LINES = 400

/**
 * The extension's code: all of it to read or edit and save, or an update's changes line by line, in a monospace field
 * (edit) or as text (read, diff).
 */
export function ExtensionCodeSheet({ t, open, onOpenChange, extension, readOnly, diff }: {
    t: Translate
    open: boolean
    onOpenChange: (open: boolean) => void
    extension: ExtensionInfo
    readOnly: boolean
    diff?: string
}) {
    const colors = useThemeColors()
    const { data: payload, isLoading, isError, refetch } = useExtensionCode(extension.id)
    const failed = isError && payload === undefined && !extension.payload
    const { mutate: updateCode, isPending } = useUpdateExtensionCode()
    const [code, setCode] = React.useState(extension.payload ?? "")
    const [shownLines, setShownLines] = React.useState(CODE_PAGE_LINES)
    // the stored code replaces the manifest's copy once it arrives
    const [loaded, setLoaded] = React.useState<string>()
    if (payload && loaded !== payload) {
        setLoaded(payload)
        setCode(payload)
    }
    const original = payload ?? extension.payload ?? ""
    const guard = useDiscardGuard(!readOnly && !diff && code !== original, () => {
        setCode(original)
        onOpenChange(false)
    })
    const changes = React.useMemo(() => diff ? lineDiff(code, diff) : null, [code, diff])
    const lines = React.useMemo(() => changes ? null : normalizeDiffCode(code).split("\n"), [changes, code])

    const save = () => {
        if (isPending || code === original || !code.length) return
        updateCode({ id: extension.id, payload: code })
    }

    const body = changes ?? lines!.map(text => ({ kind: "same" as const, text }))
    const total = body.length
    return (<>
        <Sheet dense open={open} onOpenChange={next => next ? onOpenChange(true) : guard.requestClose()} title={diff ? t("Changes", "Änderungen") : t("Code", "Code")}
            description={!readOnly && !diff ? `${extension.name} · ${t("You can edit the code of the extension here.", "Hier kannst du den Code der Erweiterung bearbeiten.")}` : extension.name}
            footer={!readOnly && !diff && !failed
                ? <Button size="lg" wrapperClassName="flex-1" loading={isPending} disabled={code === original || !code.length} onPress={save}>{t("Save", "Speichern")}</Button>
                : undefined}>
            {isLoading ? <ActivityIndicator color={colors.smAccent} />
                : failed ? <Notice text={t("The code could not be loaded.", "Der Code konnte nicht geladen werden.")}>
                    <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void refetch()} />
                </Notice>
                : !readOnly && !diff
                    ? <TextInput {...accentInput} multiline value={code} onChangeText={setCode} accessibilityLabel={t("Code", "Code")} autoCapitalize="none" autoCorrect={false}
                        spellCheck={false} textAlignVertical="top" scrollEnabled={false}
                        style={MONO} className="min-h-60 rounded-surface-sm bg-sm-surface-sunken p-3 text-xs leading-[18px] text-sm-text" />
                    : <View className="overflow-hidden rounded-surface-sm bg-sm-surface-sunken py-2">
                        {body.slice(0, shownLines).map((line, index) => (
                            <Text key={index} selectable style={MONO}
                                className={cn("px-3 text-xs leading-[18px]", line.kind === "add" ? "bg-[rgba(100,160,128,0.14)] text-sm-success"
                                    : line.kind === "del" ? "bg-[rgba(242,167,182,0.1)] text-sm-danger" : "text-sm-text-muted")}>
                                {line.kind === "add" ? "+ " : line.kind === "del" ? "- " : changes ? "  " : ""}{line.text || " "}
                            </Text>
                        ))}
                        {total > shownLines && (
                            <View className="px-1 pt-1">
                                <Button intent="text" onPress={() => setShownLines(n => n + CODE_PAGE_LINES * 2)}>
                                    {t(`Show more (${total - shownLines} lines)`, `Mehr anzeigen (${total - shownLines} Zeilen)`)}
                                </Button>
                            </View>
                        )}
                    </View>}
        </Sheet>
        {guard.question}
    </>)
}
