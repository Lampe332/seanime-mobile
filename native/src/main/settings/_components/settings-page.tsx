import { useNavBarHeight } from "@/components/navigation/app-navigation"
import { useMiniPlayerFrame, usePageBottomPad, usePageTop, usePhonePageTint } from "@/components/shared/phone-screen"
import { cn } from "@/components/ui/core/styling"
import { useSheetScroll } from "@/components/ui/sheet/sheet"
import { Heading, Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { useNavPillReport, useOnFreshOpen } from "@/lib/nav/fresh-open"
import { haptic } from "@/lib/feedback"
import { fieldBlockOf, pageKeyboardRoom } from "@/lib/keyboard-room"
import { useThemeColors } from "@/lib/theme/appearance"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { type TourScrollHost, TourScrollContext } from "@/main/_features/tour/tour-targets"
import { isFocusedRow, revealsInSheet, type SettingsPageFocus, sheetFocusNonce } from "@/main/settings/_lib/settings-focus"
import { activeJumpIndex, chipRowOffset, focusChipId, jumpLayoutFromWindow, jumpScrollMetrics, type JumpScrollEvent, miniCardRightPad, renamedChip, SETTINGS_WIDE_COLUMN_WIDTH, settingsColumnMaxWidth } from "@/main/settings/_lib/settings-page-layout"
import type { LucideIcon } from "lucide-react-native"
import ArrowLeft from "lucide-react-native/icons/arrow-left"
import React from "react"
import { Keyboard, Pressable, ScrollView, TextInput, useWindowDimensions, View } from "react-native"
import { HeadBackButton } from "@/components/shared/floating-head"
import { FLOATING_HEAD_ROW, headSlots } from "@/components/shared/page-head"
import { usePart } from "@/lib/theme/use-ui-settings"
import Animated, { Extrapolation, interpolate, useAnimatedRef, useAnimatedStyle, useReducedMotion, useScrollOffset, useSharedValue } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

/*
 * The frame of one settings area: its head (the area's icon, name and one sentence, as its entry in the list of areas
 * shows them), jump chips for long pages, and the rows below scrolling on their own. Head and chips stand still, so the
 * chips stay in reach while the rows scroll; the chip of the group at the top is lit and kept in view. The rows keep to one
 * column: 640dp on a phone, on a tablet the room up to 960dp, centred beyond it (settings-page-layout.ts).
 */

export { SETTINGS_COLUMN_WIDTH } from "@/main/settings/_lib/settings-page-layout"

type ViewRef = React.ComponentRef<typeof View>
type ScrollRef = React.ComponentRef<typeof ScrollView>
type JumpTarget = { id: string, label: string, ref: React.RefObject<ViewRef | null> }
type JumpRegistry = { add: (target: JumpTarget) => () => void }

const SettingsJumpContext = React.createContext<JumpRegistry | null>(null)
/** The title of the page around a group (SettingsGroup leaves out a heading that repeats it) */
export const SettingsPageTitleContext = React.createContext<string | undefined>(undefined)
const JumpToGroupContext = React.createContext<((group: string) => void) | null>(null)

/** For a form that takes the place of other groups on an open page: the page scrolls to it and lights its chip
 * (again when the form moves on to another `step`) */
export function useJumpHere(group: string, step?: unknown) {
    const jump = React.useContext(JumpToGroupContext)
    const jumpHere = React.useEffectEvent(() => jump?.(group))
    React.useEffect(() => jumpHere(), [step])
}

/**
 * A titled group names itself as a jump target of its page; the ref goes on its outer view. Every page has the registry:
 * the chips show once it has at least JUMP_MIN_TARGETS titled groups.
 */
export function useJumpTarget(label: string | undefined) {
    const registry = React.useContext(SettingsJumpContext)
    const ref = React.useRef<ViewRef>(null)
    React.useEffect(() => {
        if (!registry || !label) return undefined
        return registry.add({ id: label, label, ref })
    }, [registry, label])
    return ref
}

export type { SettingsPageFocus }
/** The matching row hands the page its view; the page scrolls it into sight */
export type RowReveal = (row: React.RefObject<ViewRef | null>) => void

type FocusContextValue = { focus: SettingsPageFocus, reveal: RowReveal }
const SettingsFocusContext = React.createContext<FocusContextValue | null>(null)

/** For a row of the kit: set when this row is the one the page was opened on */
export function useRowFocus(label: string, group: string | undefined) {
    const context = React.useContext(SettingsFocusContext)
    // a row in a sheet is brought into sight by the sheet's own scroll; the page stays on the sheet's control
    const sheetScroll = useSheetScroll()
    if (!context || !isFocusedRow(context.focus, label, group)) return null
    return { nonce: context.focus.nonce, reveal: revealsInSheet(context.focus, !!sheetScroll) && sheetScroll ? sheetScroll : context.reveal }
}

/**
 * For the control that opens a sheet: the hit's nonce when its row stands in this sheet (SettingsSearchEntry.sheet), so
 * the control opens the sheet and the row glows there. The page itself stays on the group of the control.
 */
export function useSheetFocus(sheet: string, group: string | undefined): number | null {
    return sheetFocusNonce(React.useContext(SettingsFocusContext)?.focus, sheet, group)
}

/** The page's focus where a sheet's body can take it along (SheetFocusCarry) */
export function usePageFocus(): FocusContextValue | null {
    return React.useContext(SettingsFocusContext)
}

/**
 * A sheet's body renders in the @rn-primitives portal at the app root (PortalHost), outside the page's providers: its
 * rows never saw the page's focus, the sheet opened on its top and nothing glowed. A sheet a hit opened hands the
 * focus (usePageFocus, read outside the sheet) to its rows with this.
 */
export function SheetFocusCarry({ value, children }: { value: FocusContextValue | null, children: React.ReactNode }) {
    return <SettingsFocusContext.Provider value={value}>{children}</SettingsFocusContext.Provider>
}

/*
 * A page mounts its first groups with it and the rest a few per frame after, as a transition: an area of 20+ groups
 * mounted in the frames of its slide-in and dropped them. Heading, note and jump target of every group are there at
 * once (the chips and the page height start right); a page opened on a row (`focus`) mounts everything at once.
 */
// One group with the page: three (Appearance: colours, banner pictures, sorting) cost 40 ms in its first frame (S22)
const EAGER_GROUPS = 1
const GROUPS_PER_FRAME = 1
const GroupGateContext = React.createContext<{ next: () => number, limit: number } | null>(null)

function GroupGate({ all, children }: { all: boolean, children: React.ReactNode }) {
    const [counter] = React.useState(() => {
        let count = 0
        return { next: () => count++, count: () => count }
    })
    const [limit, setLimit] = React.useState(EAGER_GROUPS)
    React.useEffect(() => {
        if (all || limit === Infinity) return
        const frame = requestAnimationFrame(() => React.startTransition(() => {
            setLimit(limit >= counter.count() ? Infinity : limit + GROUPS_PER_FRAME)
        }))
        return () => cancelAnimationFrame(frame)
    }, [all, counter, limit])
    const value = React.useMemo(() => ({ next: counter.next, limit: all ? Infinity : limit }), [all, counter, limit])
    return <GroupGateContext.Provider value={value}>{children}</GroupGateContext.Provider>
}

/** Whether a group's rows mount yet (GroupGate); outside a settings page always */
export function useGroupReady() {
    const gate = React.useContext(GroupGateContext)
    const [index] = React.useState(() => gate?.next() ?? 0)
    return !gate || index < gate.limit
}

/** Under this many titled groups a page is short enough to see at once */
const JUMP_MIN_TARGETS = 3
const AT_START = { x: 0, y: 0 }

export function SettingsPage({ icon: Icon, title, summary, onBack, jump = true, pane, bottomPad, focus, children }: {
    icon: LucideIcon
    title: string
    summary: string
    /** the phone's way back to the list of areas; a pane stands beside the list and has none */
    onBack?: () => void
    /** chips that jump to the page's titled groups (on by default; they show from three groups on) */
    jump?: boolean
    /** the right pane of the tablet's two panes: the screen's head and sides belong to the panes around it */
    pane?: boolean
    bottomPad?: number
    /** the group and row a search hit points at: the page scrolls there and the row lights up for a moment */
    focus?: SettingsPageFocus | null
    children: React.ReactNode
}) {
    const colors = useThemeColors()
    const glass = useGlassParts()
    const t = useTr()
    const insets = useSafeAreaInsets()
    const top = usePageTop()
    const pageTint = usePhonePageTint()
    const barHeight = useNavBarHeight()
    const { rail, isTablet } = useTabletLayout()
    const { height, width: windowWidth } = useWindowDimensions()
    const mini = useMiniPlayerFrame()
    const [frameBox, setFrameBox] = React.useState({ x: 0, width: 0 })
    const ownBottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)
    const reducedMotion = useReducedMotion()

    const frameRef = React.useRef<ViewRef>(null)
    const scrollRef = useAnimatedRef<Animated.ScrollView>()
    // The top of the rows' content: positions are taken against it, a stale offset cannot shift them (T1)
    const contentTopRef = React.useRef<ViewRef>(null)
    const chipRowRef = React.useRef<ScrollRef>(null)
    const offset = React.useRef(0)
    const viewport = React.useRef(0)
    const content = React.useRef(0)
    const started = React.useRef(false)
    const tourScroll = React.useMemo<TourScrollHost>(() => ({
        centre: rect => scrollRef.current?.scrollTo({ y: Math.max(0, offset.current + rect.top + rect.height / 2 - height / 2), animated: false }),
    }), [height])

    const [targets, setTargets] = React.useState<JumpTarget[]>([])
    const registry = React.useMemo<JumpRegistry>(() => ({
        add: target => {
            setTargets(list => [...list.filter(other => other.id !== target.id), target])
            return () => setTargets(list => list.filter(other => other !== target))
        },
    }), [])

    // Where each group starts in the rows; the chips follow the groups' order on the page, not the order they mounted in
    const [tops, setTops] = React.useState<Record<string, number>>({})
    const chips = React.useMemo(() => [...targets].sort((a, b) =>
        (tops[a.id] ?? Number.MAX_SAFE_INTEGER) - (tops[b.id] ?? Number.MAX_SAFE_INTEGER)), [targets, tops])
    const showChips = chips.length >= JUMP_MIN_TARGETS
    const chipsRef = React.useRef(chips)
    const topsRef = React.useRef(tops)

    const [activeId, setActiveId] = React.useState<string | null>(null)
    // A tapped chip stays lit while its jump runs (the last groups cannot all reach the top); the next drag ends that
    const pinned = React.useRef(false)
    const activeIdRef = React.useRef<string | null>(null)
    React.useEffect(() => {
        activeIdRef.current = activeId
    }, [activeId])
    const refreshActive = React.useCallback(() => {
        if (pinned.current) return
        const list = chipsRef.current
        // renamed by a change of language and not measured yet: the lit chip stays until its place is known
        if (list.some(chip => chip.id === activeIdRef.current && topsRef.current[chip.id] === undefined)) return
        const index = activeJumpIndex({
            tops: list.map(chip => topsRef.current[chip.id] ?? Number.MAX_SAFE_INTEGER),
            scrollY: offset.current,
            viewportHeight: viewport.current,
            contentHeight: content.current,
        })
        const id = list[index]?.id ?? null
        setActiveId(previous => previous === id ? previous : id)
    }, [])

    // The throttled onScroll can miss where a fling settles; its end reports it, so the end of the rows lights the last chip
    const reportPill = useNavPillReport()

    // V3 (tablet pane, R21a): opened anew from More (not by Back) the rows start at their top again
    useOnFreshOpen(() => {
        offset.current = 0
        scrollRef.current?.scrollTo({ y: 0, animated: false })
    })

    /*
     * Stresstest 12 (R21a): on the phone the big head folds to its one line (Back and title) as the rows scroll, on the UI
     * thread; the chips below it stay. Only when the rows reach well past the fold, so a short page cannot rock at its end.
     */
    const scrollY = useScrollOffset(scrollRef)
    const fold = useSharedValue(0)
    const canFold = useSharedValue(false)
    const foldStyle = useAnimatedStyle(() => {
        if (fold.value === 0) return {}
        if (!canFold.value) return { height: fold.value, opacity: 1 }
        const y = Math.max(0, scrollY.value)
        return {
            height: interpolate(y, [0, fold.value], [fold.value, 0], Extrapolation.CLAMP),
            opacity: interpolate(y, [0, fold.value * 0.6], [1, 0], Extrapolation.CLAMP),
        }
    })
    const smallTitleStyle = useAnimatedStyle(() => ({
        opacity: canFold.value && fold.value > 0 ? interpolate(scrollY.value, [fold.value * 0.5, fold.value], [0, 1], Extrapolation.CLAMP) : 0,
    }))
    const readFold = (height: number) => {
        if (height > 0 && Math.abs(fold.value - height) > 0.5) fold.set(height)
        fitRoom()
    }

    /*
     * Stresstest 20 (R21a): room under the rows so the last group can reach the top and its chip ("Motion") lights; the
     * end room counts the folded head too. `endRoomShown`: the room in the content height last laid out.
     */
    const [endRoom, setEndRoom] = React.useState(0)
    const endRoomShown = React.useRef(0)
    // the rows' height with the head open (taken at the top): the fold's own growth must not move the end room
    const viewportOpen = React.useRef(0)
    const fitRoom = () => {
        if (offset.current < 1 || viewportOpen.current === 0) viewportOpen.current = viewport.current
        const tops = Object.values(topsRef.current)
        const rows = content.current - endRoomShown.current
        canFold.set(!pane && rows - viewportOpen.current > fold.value * 2 + 48)
        if (pane || tops.length < JUMP_MIN_TARGETS || viewportOpen.current === 0 || rows === 0) return
        const lastTop = Math.max(...tops)
        const room = Math.max(0, Math.ceil(lastTop + viewportOpen.current + fold.value + 8 - rows))
        setEndRoom(previous => Math.abs(previous - room) < 2 ? previous : room)
    }
    const readScroll = (event: JumpScrollEvent) => {
        const metrics = jumpScrollMetrics(event)
        offset.current = metrics.scrollY
        reportPill(metrics.scrollY)
        if (metrics.viewportHeight > 0) viewport.current = metrics.viewportHeight
        if (metrics.contentHeight > 0) content.current = metrics.contentHeight
        if (showChips) refreshActive()
    }

    React.useEffect(() => {
        // The ids are the groups' names in the app's language: after a change the lit chip is the one on the same group
        const renamed = renamedChip(chipsRef.current, chips, activeIdRef.current)
        chipsRef.current = chips
        topsRef.current = tops
        if (renamed) {
            activeIdRef.current = renamed.id
            setActiveId(renamed.id)
        }
        else if (!chips.some(chip => chip.id === activeIdRef.current)) pinned.current = false
        refreshActive()
    }, [chips, tops, refreshActive])

    // Also takes the offset anew: after a rotation Android moved it without a scroll event
    const measure = React.useCallback(() => {
        const frame = frameRef.current
        const contentTop = contentTopRef.current
        const list = chipsRef.current
        if (!frame || !contentTop || list.length === 0) return
        frame.measureInWindow((_frameX, frameY) => contentTop.measureInWindow((_contentX, contentY) => {
            const ys: Record<string, number> = {}
            let left = list.length
            const done = () => {
                left -= 1
                if (left > 0) return
                const { scrollY, tops: next } = jumpLayoutFromWindow({ frameY, contentY, targetYs: ys })
                offset.current = scrollY
                setTops(previous => {
                    const keys = Object.keys(next)
                    const same = keys.length === Object.keys(previous).length && keys.every(key => previous[key] === next[key])
                    return same ? previous : next
                })
                // unchanged tops run no effect; the offset may still have moved
                refreshActive()
                fitRoom()
            }
            for (const target of list) {
                const node = target.ref.current
                if (!node) {
                    done()
                    continue
                }
                node.measureInWindow((_x, y) => {
                    ys[target.id] = y
                    done()
                })
            }
        }))
    }, [refreshActive])

    // Measured once the groups have laid out (the effect above has handed over the new chips)
    React.useEffect(() => {
        if (targets.length < JUMP_MIN_TARGETS) return undefined
        const frame = requestAnimationFrame(measure)
        return () => cancelAnimationFrame(frame)
    }, [targets, measure])

    /** Scrolls the rows so that the view stands `lead(its height)` under their top edge */
    const scrollToNode = React.useCallback((node: ViewRef, lead: (height: number) => number) => {
        const contentTop = contentTopRef.current
        if (!contentTop) return
        contentTop.measureInWindow((_contentX, contentY) => node.measureInWindow((_x, y, _width, nodeHeight) => {
            scrollRef.current?.scrollTo({ y: Math.max(0, y - contentY - lead(nodeHeight)), animated: !reducedMotion })
        }))
    }, [reducedMotion])

    const jumpTo = (target: JumpTarget) => {
        const node = target.ref.current
        if (!frameRef.current || !node) return
        haptic("tick")
        pinned.current = true
        setActiveId(target.id)
        scrollToNode(node, () => 4)
    }

    /*
     * A search hit: its row reports itself once it has mounted and is brought a third down the visible rows, so its group
     * title and neighbours show around it. A row that is not on the page right now (it depends on a state) or a hit that is
     * a group leaves the jump to the group's title.
     */
    const revealed = React.useRef(false)
    const focusTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const whenLaidOut = React.useCallback((run: () => void) => {
        let tries = 0
        // the first content size puts a new page at its top (below); the jump must come after it
        const attempt = () => {
            if (started.current || tries >= 20) run()
            else {
                tries += 1
                focusTimer.current = setTimeout(attempt, 50)
            }
        }
        clearTimeout(focusTimer.current)
        focusTimer.current = setTimeout(attempt, 50)
    }, [])
    const focusGroup = focus?.group
    // a row in a sheet glows there (useSheetFocus); the page stays on its group, the jump below
    const focusSheet = focus?.sheet
    const reveal = React.useCallback<RowReveal>(row => {
        if (focusSheet) return
        revealed.current = true
        whenLaidOut(() => {
            // the row stands a third down, so the line at the top still crosses the group before: its chip is lit instead
            const chip = focusChipId(chipsRef.current.map(target => target.id), focusGroup)
            pinned.current = chip !== null
            if (chip !== null) setActiveId(chip)
            if (row.current) scrollToNode(row.current, rowHeight => Math.max(24, (viewport.current - rowHeight) / 3))
        })
    }, [focusGroup, focusSheet, scrollToNode, whenLaidOut])
    const focusContext = React.useMemo(() => focus ? { focus, reveal } : null, [focus, reveal])
    const jumpToGroup = React.useCallback((group: string) => whenLaidOut(() => {
        const list = chipsRef.current
        const node = list.find(target => target.id === group)?.ref.current
        if (!node) return
        // like a tapped chip: a group near the end ("Left out") cannot reach the top, so the scroll alone lit the one before
        const chip = focusChipId(list.map(target => target.id), group)
        pinned.current = chip !== null
        if (chip !== null) setActiveId(chip)
        scrollToNode(node, () => 4)
    }), [scrollToNode, whenLaidOut])
    React.useEffect(() => {
        const group = focus?.group
        if (!group) return undefined
        const timer = setTimeout(() => {
            if (!revealed.current) jumpToGroup(group)
        }, focus.labels ? 300 : 0)
        return () => {
            clearTimeout(timer)
            revealed.current = false
        }
    }, [focus, jumpToGroup])
    React.useEffect(() => () => clearTimeout(focusTimer.current), [])

    /*
     * Edge-to-edge (SDK 54 on): Android no longer shrinks the window for the keyboard, so it covered the fields of the
     * lower rows (sign-in of Media server, N3). The rows get room under them as far as the keyboard reaches into the
     * frame, and a covered field of this page (a field in a sheet is no child of the frame) is lifted above it.
     */
    const [keyboardPad, setKeyboardPad] = React.useState(0)
    React.useEffect(() => {
        let lifting = 0
        const lift = (keyboardTop: number) => {
            const frame = frameRef.current
            if (!frame) return
            frame.measureInWindow((_frameX, frameY, _frameWidth, frameHeight) => {
                const frameBottom = frameY + frameHeight
                setKeyboardPad(pageKeyboardRoom({ keyboardTop, frameBottom }).pad)
                const field = TextInput.State.currentlyFocusedInput()
                if (!field) return
                cancelAnimationFrame(lifting)
                // two frames: the pad lays out first, a field near the end has no room to come up before it
                lifting = requestAnimationFrame(() => {
                    lifting = requestAnimationFrame(() => field.measureLayout(frame, () => field.measureInWindow((_x, y, _width, fieldHeight) => {
                        const scroll = (block?: { top: number, bottom: number }) => {
                            const { scrollBy } = pageKeyboardRoom({ keyboardTop, frameBottom, fieldBottom: y + fieldHeight, frameTop: frameY, block })
                            if (scrollBy > 0) scrollRef.current?.scrollTo({ y: offset.current + scrollBy, animated: !reducedMotion })
                        }
                        // a field's row with its hint comes up whole, not only the text box (tablet run 4.5.0 R2)
                        const block = fieldBlockOf(field) as ViewRef | null
                        if (block) block.measureInWindow((_bx, blockY, _bw, blockHeight) => scroll({ top: blockY, bottom: blockY + blockHeight }))
                        else scroll()
                    }), () => undefined))
                })
            })
        }
        const show = Keyboard.addListener("keyboardDidShow", event => lift(event.endCoordinates.screenY))
        const hide = Keyboard.addListener("keyboardDidHide", () => {
            cancelAnimationFrame(lifting)
            setKeyboardPad(0)
        })
        return () => {
            cancelAnimationFrame(lifting)
            show.remove()
            hide.remove()
        }
    }, [reducedMotion])

    // The chip row follows the lit chip so it stays in view
    const chipLayouts = React.useRef<Record<string, { x: number, width: number }>>({})
    const chipRowWidth = React.useRef(0)
    const chipContentWidth = React.useRef(0)
    const followChip = React.useCallback(() => {
        const id = activeIdRef.current
        const chip = id ? chipLayouts.current[id] : undefined
        if (!chip || chipRowWidth.current === 0) return
        chipRowRef.current?.scrollTo({
            x: chipRowOffset({ chipX: chip.x, chipWidth: chip.width, rowWidth: chipRowWidth.current, contentWidth: chipContentWidth.current }),
            animated: !reducedMotion,
        })
    }, [reducedMotion])
    React.useEffect(followChip, [activeId, followChip])

    // The phone page is centred like every phone tab; the pane is centred in its room once that is wider than its column
    const column = pane ? undefined : { width: "100%" as const, maxWidth: settingsColumnMaxWidth(isTablet), alignSelf: "center" as const }
    const side = pane ? "" : "px-4"
    const cardPad = miniCardRightPad({ frameX: frameBox.x, frameWidth: frameBox.width, maxWidth: column?.maxWidth, windowWidth,
        card: mini?.kind === "card" ? mini : null })
    const frameWidth = React.useRef(0)
    const readFrame = () => frameRef.current?.measureInWindow((x, _y, width) => {
        setFrameBox(previous => previous.x === x && previous.width === width ? previous : { x, width })
        // A new width (rotation) moves every group: a pinned chip no longer stands for what shows, the tops are measured anew
        if (frameWidth.current > 0 && width !== frameWidth.current) {
            pinned.current = false
            if (showChips) requestAnimationFrame(measure)
        }
        frameWidth.current = width
    })

    // part "headers" New (Kritik 21): the round glass Back of the other New pages, the title under its free row
    const { floating } = headSlots(usePart("headers"))
    const page = (
        <View className="flex-1" style={pane ? { width: "100%", maxWidth: SETTINGS_WIDE_COLUMN_WIDTH } : { paddingTop: top, ...(!rail && pageTint ? { backgroundImage: pageTint } : null) }}>
            {pane ? (
                <View className="flex-row items-center gap-3.5 pb-4">
                    <Icon size={22} color={colors.smAccent} />
                    <View className="min-w-0 flex-1 gap-0.5">
                        <Text accessibilityRole="header" className="text-[22px] font-bold leading-[27.5px] tracking-[-0.44px]">{title}</Text>
                        <Muted className="text-[13px] leading-[19px]">{summary}</Muted>
                    </View>
                </View>
            ) : floating && !!onBack ? (
                <View style={column} className="gap-1 px-4 pb-4">
                    <View style={{ height: FLOATING_HEAD_ROW }} className="flex-row items-center gap-3">
                        <HeadBackButton onBack={onBack} label={t("Back to settings", "Zurück zu den Einstellungen")} />
                        <Animated.View style={smallTitleStyle} className="min-w-0 flex-1" importantForAccessibility="no-hide-descendants">
                            <Text numberOfLines={1} className="text-[17px] font-semibold">{title}</Text>
                        </Animated.View>
                    </View>
                    <Animated.View style={foldStyle} className="overflow-hidden">
                        <View className="gap-1" onLayout={event => readFold(event.nativeEvent.layout.height)}>
                            <Heading accessibilityRole="header" className="min-w-0">{title}</Heading>
                            <View className="flex-row items-center gap-2">
                                <Icon size={18} color={colors.smAccent} />
                                <Muted className="min-w-0 flex-1 text-[13px] leading-[19px]">{summary}</Muted>
                            </View>
                        </View>
                    </Animated.View>
                </View>
            ) : (
                <View style={column} className="gap-1 px-4 pb-4">
                    <View className="-ml-3 flex-row items-center gap-1 pt-1">
                        {!!onBack && <Pressable accessibilityRole="button" accessibilityLabel={t("Back to settings", "Zurück zu den Einstellungen")} onPress={onBack}
                            className="h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                            <ArrowLeft size={24} color={colors.smText} />
                        </Pressable>}
                        <Heading accessibilityRole="header" className="min-w-0 flex-1">{title}</Heading>
                    </View>
                    <Animated.View style={foldStyle} className="overflow-hidden">
                        <View className="flex-row items-center gap-2" onLayout={event => readFold(event.nativeEvent.layout.height)}>
                            <Icon size={18} color={colors.smAccent} />
                            <Muted className="min-w-0 flex-1 text-[13px] leading-[19px]">{summary}</Muted>
                        </View>
                    </Animated.View>
                </View>
            )}
            {showChips && (
                <View style={column}>
                    <ScrollView ref={chipRowRef} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentOffset={AT_START}
                        onLayout={event => {
                            chipRowWidth.current = event.nativeEvent.layout.width
                            followChip()
                        }}
                        onContentSizeChange={width => {
                            chipContentWidth.current = width
                            followChip()
                        }}
                        contentContainerClassName={`gap-2 pb-3 ${side}`}>
                        {chips.map(target => {
                            const selected = target.id === activeId
                            // with glass the chosen chip is lightened glass like the segments (Kritik 6, 32), not the accent tint
                            const look = glass ? (selected ? glass.capsule : glass.small) : selected ? { backgroundColor: colors.smAccentSoft } : undefined
                            return <Pressable key={target.id} accessibilityRole="button" accessibilityLabel={target.label} accessibilityState={{ selected }}
                                hitSlop={{ top: 6, bottom: 6 }} onPress={() => jumpTo(target)}
                                onLayout={event => {
                                    chipLayouts.current[target.id] = { x: event.nativeEvent.layout.x, width: event.nativeEvent.layout.width }
                                    // longer or shorter names (language, text size) move the lit chip
                                    if (target.id === activeIdRef.current) followChip()
                                }}
                                style={look}
                                className={cn("h-9 justify-center rounded-full px-3.5", selected || glass ? "active:opacity-80" : "bg-sm-surface-raised active:bg-sm-surface-control")}>
                                <Text style={glass ? { color: selected ? glass.capsuleLabel : glass.labelMuted } : undefined}
                                    className={cn("text-[13px]", selected ? (glass ? "font-semibold" : "font-medium text-sm-accent") : "font-medium text-sm-text-muted")}>{target.label}</Text>
                            </Pressable>
                        })}
                    </ScrollView>
                </View>
            )}
            <View ref={frameRef} collapsable={false} className="flex-1" onLayout={readFrame}>
                <Animated.ScrollView
                    ref={scrollRef}
                    className="flex-1"
                    // a tap on a button reaches it while the keyboard is open, instead of only closing the keyboard (stress test 4.5.0 C-F6)
                    keyboardShouldPersistTaps="handled"
                    // A new area starts at its top: Android reuses the native scroll view of the area before, with its offset
                    contentOffset={AT_START}
                    onLayout={event => {
                        viewport.current = event.nativeEvent.layout.height
                        fitRoom()
                    }}
                    onContentSizeChange={(_width, contentHeight) => {
                        content.current = contentHeight
                        endRoomShown.current = endRoom
                        fitRoom()
                        // the chips were picked with the old height: after a sign-in the end rule lit the last group ("Progress")
                        if (showChips) refreshActive()
                        if (!started.current) {
                            started.current = true
                            offset.current = 0
                            scrollRef.current?.scrollTo({ y: 0, animated: false })
                        }
                        if (showChips) requestAnimationFrame(measure)
                    }}
                    onScrollBeginDrag={() => { pinned.current = false }}
                    onScroll={event => readScroll(event.nativeEvent)}
                    onScrollEndDrag={event => readScroll(event.nativeEvent)}
                    onMomentumScrollEnd={event => readScroll(event.nativeEvent)}
                    scrollEventThrottle={64}
                    contentContainerStyle={{ ...column, paddingBottom: (bottomPad ?? ownBottom) + keyboardPad + endRoom, ...(cardPad > 0 ? { paddingRight: Math.max(pane ? 0 : 16, cardPad) } : null) }}
                    contentContainerClassName={`gap-6 ${side}`}
                >
                    <View ref={contentTopRef} collapsable={false} pointerEvents="none" className="absolute left-0 top-0 h-px w-px" />
                    {children}
                </Animated.ScrollView>
            </View>
        </View>
    )

    return (
        <SettingsPageTitleContext value={title}>
        <TourScrollContext value={tourScroll}>
            <SettingsJumpContext.Provider value={jump ? registry : null}>
                <JumpToGroupContext.Provider value={jump ? jumpToGroup : null}>
                    <SettingsFocusContext.Provider value={focusContext}>
                        <GroupGate all={!!focus}>
                            {pane ? <View className="flex-1 items-center">{page}</View> : page}
                        </GroupGate>
                    </SettingsFocusContext.Provider>
                </JumpToGroupContext.Provider>
            </SettingsJumpContext.Provider>
        </TourScrollContext>
        </SettingsPageTitleContext>
    )
}
