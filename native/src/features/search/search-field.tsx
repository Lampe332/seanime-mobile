import { SearchField, TextAction } from "@/components/shared/phone-kit"
import { Text } from "@/components/ui/text/text"
import { useDebounce } from "@/hooks/use-debounce"
import { type Translate } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { type SearchFilterChip } from "@/features/search/logic/search-phone"
import History from "lucide-react-native/icons/rotate-ccw-clock"
import Star from "lucide-react-native/icons/star"
import X from "lucide-react-native/icons/x"
import React from "react"
import { Pressable, ScrollView, type TextInputInstance, View } from "react-native"


/**
 * The active filters as removable chips ("Remove Action" for screen readers) in one sideways row, and one way to clear
 * them all at its end. Unlike the chosen sort they sit on the raised surface with the accent only on their ✕.
 */
export function ActiveFilters({ t, chips, onRemove, onClear }: { t: Translate, chips: SearchFilterChip[], onRemove: (id: string) => void, onClear: () => void }) {
    const colors = useThemeColors()
    return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={t("Active filters", "Aktive Filter")}
            className="-mx-4 grow-0" contentContainerClassName="items-center gap-2 px-4">
            {chips.map(chip => (
                <Pressable key={chip.id} accessibilityRole="button" accessibilityLabel={t(`Remove ${chip.name}`, `${chip.name} entfernen`)} onPress={() => onRemove(chip.id)}
                    className="min-h-12 max-w-[80vw] flex-row items-center gap-1.5 rounded-full bg-sm-surface-raised py-1 pl-4 pr-3 active:bg-sm-surface-control">
                    {chip.kind === "minScore" && <Star size={16} color={colors.smTextMuted} />}
                    <Text numberOfLines={1} className="shrink text-sm font-semibold leading-[18px]">{chip.label}</Text>
                    <X size={16} color={colors.smAccent} />
                </Pressable>
            ))}
            <View className="-ml-1"><TextAction label={t("Clear filters", "Filter zurücksetzen")} onPress={onClear} /></View>
        </ScrollView>
    )
}

/** The search field with its own text: typing re-renders this alone; the title is committed after a 400 ms pause */
export function SearchTitleInput({ title, onCommit, onSubmit, onEmptyChange, inputRef, autoFocus, placeholder }: {
    title: string
    onCommit: (title: string) => void
    onSubmit: (text: string) => void
    onEmptyChange: (empty: boolean) => void
    inputRef: React.RefObject<TextInputInstance | null>
    autoFocus: boolean
    placeholder: string
}) {
    const [input, setInput] = React.useState(title)
    const [shownTitle, setShownTitle] = React.useState(title)
    if (title !== shownTitle) {
        setShownTitle(title)
        if (title.trim() !== input.trim()) setInput(title)
    }
    const debouncedInput = useDebounce(input, 400)
    React.useEffect(() => {
        onCommit(debouncedInput)
    }, [debouncedInput, onCommit])
    const empty = input === ""
    React.useEffect(() => {
        onEmptyChange(empty)
    }, [empty, onEmptyChange])
    const onInput = (value: string) => {
        setInput(value)
        if (value) return
        onCommit("")
        // The ✕ goes away with the words; the field keeps the focus (and the keyboard) for new ones.
        inputRef.current?.focus()
    }
    return <SearchField value={input} onChangeText={onInput} onSubmit={() => onSubmit(input)} inputRef={inputRef} autoFocus={autoFocus} placeholder={placeholder} />
}

/** The last searches under the empty field: a tap searches again, the ✕ forgets one, "Clear" all (recent-searches.ts) */
export function RecentSearches({ t, terms, onSearch, onRemove, onClear, list }: {
    t: Translate, terms: string[], onSearch: (term: string) => void, onRemove: (term: string) => void, onClear: () => void
    /** New: a "Recent" list as in iOS 27's search, so an old word does not look like a running filter chip */
    list?: boolean
}) {
    const colors = useThemeColors()
    if (list) return (
        <View accessibilityLabel={t("Recent searches", "Letzte Suchen")}>
            <View className="min-h-10 flex-row items-center justify-between">
                <Text className="text-[15px] font-semibold text-sm-text-muted">{t("Recent", "Zuletzt gesucht")}</Text>
                <View className="-mr-2"><TextAction label={t("Clear", "Leeren")} onPress={onClear} /></View>
            </View>
            {terms.slice(0, 5).map(term => (
                <View key={term} className="min-h-12 flex-row items-center">
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Search ${term}`, `${term} suchen`)} onPress={() => onSearch(term)}
                        className="min-h-12 flex-1 flex-row items-center gap-3 rounded-xl active:bg-sm-surface-control">
                        <History size={18} color={colors.smTextMuted} />
                        <Text numberOfLines={1} className="shrink text-base">{term}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Remove ${term} from recent searches`, `${term} aus den letzten Suchen entfernen`)}
                        onPress={() => onRemove(term)} className="-mr-3 min-h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                        <X size={16} color={colors.smTextMuted} />
                    </Pressable>
                </View>
            ))}
        </View>
    )
    return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t("Recent searches", "Letzte Suchen")}
            keyboardShouldPersistTaps="handled" className="-mx-4 grow-0" contentContainerClassName="items-center gap-2 px-4">
            {terms.map(term => (
                <View key={term} className="min-h-12 max-w-[80vw] flex-row items-center overflow-hidden rounded-full bg-sm-surface-raised">
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Search ${term}`, `${term} suchen`)} onPress={() => onSearch(term)}
                        className="min-h-12 shrink flex-row items-center gap-1.5 py-1 pl-4 pr-1 active:bg-sm-surface-control">
                        <History size={16} color={colors.smTextMuted} />
                        <Text numberOfLines={1} className="shrink text-sm font-semibold leading-[18px]">{term}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Remove ${term} from recent searches`, `${term} aus den letzten Suchen entfernen`)}
                        onPress={() => onRemove(term)} className="min-h-12 w-12 items-center justify-center active:bg-sm-surface-control">
                        <X size={16} color={colors.smTextMuted} />
                    </Pressable>
                </View>
            ))}
            <View className="-ml-1"><TextAction label={t("Clear", "Leeren")} onPress={onClear} /></View>
        </ScrollView>
    )
}
