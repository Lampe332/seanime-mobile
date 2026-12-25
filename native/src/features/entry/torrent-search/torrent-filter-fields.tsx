import { Text } from "@/components/ui/text/text"
import React from "react"
import { TextInput, View } from "react-native"
import { accentInput } from "@/lib/theme/tokens"

/** One filter inside the open filters: its name (an action beside it), a note, the choices */
export function FilterField({ label, note, action, children }: { label: string, note?: string, action?: React.ReactNode, children: React.ReactNode }) {
    return <View className="gap-1.5">
        {action
            ? <View className="min-h-6 flex-row items-center justify-between gap-3">
                <Text className="min-w-0 flex-1 text-sm font-semibold">{label}</Text>
                <View className="-my-3 -mr-2">{action}</View>
            </View>
            : <Text className="text-sm font-semibold">{label}</Text>}
        {!!note && <Text className="text-[13px] leading-[19px] text-sm-text-muted">{note}</Text>}
        {children}
    </View>
}

/** A field for digits only: the episode searched for */
export function EpisodeField({ label, value, onChange }: { label: string, value: string, onChange: (value: string) => void }) {
    // emptied, the search takes episode 1, but the field stays empty: else "5" typed next became "15"
    const [typed, setTyped] = React.useState(value)
    const change = (text: string) => {
        const digits = text.replace(/\D/g, "")
        setTyped(digits)
        onChange(digits)
    }
    return <View className="gap-1.5">
        <Text className="text-sm font-semibold">{label}</Text>
        <TextInput {...accentInput} value={(Number(typed) || 1) === Number(value) ? typed : value} onChangeText={change} keyboardType="number-pad" accessibilityLabel={label}
            className="min-h-[52px] rounded-surface bg-sm-surface-raised px-4 font-sans text-base text-sm-text" style={{ fontVariant: ["tabular-nums"] }} />
    </View>
}
