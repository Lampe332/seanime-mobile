import { Button } from "@/components/ui/button/button"
import { Dialog, Sheet } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import React from "react"
import { Keyboard } from "react-native"


/** Asks before something that cannot be undone. */
export function ConfirmSheet({ open, onOpenChange, title, text, action, cancel, danger, compact, onConfirm }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    title: string
    text: string
    action: string
    /** the label of the button that keeps things as they are (default "Cancel") */
    cancel?: string
    danger?: boolean
    /** a centred dialog instead of a sheet, for a question asked on top of a tablet dialog */
    compact?: boolean
    onConfirm: () => void
}) {
    const t = useTr()
    const Frame = compact ? Dialog : Sheet
    return <Frame title={title} open={open} onOpenChange={onOpenChange}
        footer={<>
            <Button intent="secondary" labelLines={2} wrapperClassName={compact ? undefined : "flex-1"} onPress={() => onOpenChange(false)}>{cancel ?? t("Cancel", "Abbrechen")}</Button>
            <Button intent={danger ? "danger" : "primary"} labelLines={2} wrapperClassName={compact ? undefined : "flex-1"} onPress={() => {
                onOpenChange(false)
                onConfirm()
            }}>{action}</Button>
        </>}>
        <Text className="text-[15px] leading-[23px] text-sm-text-muted">{text}</Text>
    </Frame>
}

/**
 * Asks before a sheet with unsaved changes closes (Back, X, a tap beside it, Cancel), the same question everywhere.
 * `requestClose` goes where the sheet closes, `question` beside the sheet; `close` runs at once while nothing changed.
 */
export function useDiscardGuard(dirty: boolean, close: () => void) {
    const t = useTr()
    const { isTablet } = useTabletLayout()
    const [asking, setAsking] = React.useState(false)
    return {
        requestClose: () => {
            if (!dirty) return close()
            Keyboard.dismiss()
            setAsking(true)
        },
        question: <ConfirmSheet compact={isTablet} open={asking} onOpenChange={setAsking} danger
            title={t("Discard changes?", "Änderungen verwerfen?")}
            text={t("Your changes are not saved yet.", "Deine Änderungen sind noch nicht gespeichert.")}
            action={t("Discard", "Verwerfen")} cancel={t("Keep editing", "Weiter bearbeiten")} onConfirm={close} />,
    }
}
