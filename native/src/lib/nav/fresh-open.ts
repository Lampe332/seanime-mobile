import { useNavigation } from "expo-router"
import React from "react"
import { navPillOpenAt, navPillScrolled } from "@/lib/nav/nav-pill"

/*
 * fresh-open.ts (Vollprüfung V3): every page is a tab that stays mounted (backBehavior "history"), so a page opened anew
 * showed the scroll offset of its last visit. A page that comes to the front while the tab history got shorter was reached
 * with Back and keeps its place; any other way there (a push, a bar tap, the More menu) opens it at the top.
 */

type NavState = { history?: readonly unknown[], routes?: readonly unknown[] } | undefined

/** The tab navigator's history length; its routes when it keeps none */
export function navHistoryLength(state: NavState): number {
    return state?.history?.length ?? state?.routes?.length ?? 0
}

/** `left`: the history's length when the page went to the back; `now`: when it came to the front again */
export function openedAnew(left: number | null, now: number): boolean {
    return left !== null && now >= left
}

/** Calls `onFresh` when the page comes to the front opened anew, not by Back (the first mount starts at the top anyway) */
export function useOnFreshOpen(onFresh: () => void) {
    const navigation = useNavigation()
    const latest = React.useRef(onFresh)
    React.useEffect(() => {
        latest.current = onFresh
    })
    React.useEffect(() => {
        let left: number | null = null
        const offBlur = navigation.addListener("blur", () => {
            left = navHistoryLength(navigation.getState() as NavState)
        })
        const offFocus = navigation.addListener("focus", () => {
            if (openedAnew(left, navHistoryLength(navigation.getState() as NavState))) latest.current()
        })
        return () => {
            offBlur()
            offFocus()
        }
    }, [navigation])
}

/**
 * R17 (Stresstest 7): only the page in front moves the pill. Tabs stay mounted, so a fling still running on the page just
 * left (or a hidden page's late scroll end) shrank the pill of the page opened next; every page reports through this.
 */
export function useNavPillReport(): (y: number) => void {
    const navigation = useNavigation()
    const state = React.useRef({ focused: navigation.isFocused(), y: 0 })
    React.useEffect(() => {
        const offFocus = navigation.addListener("focus", () => {
            state.current.focused = true
            navPillOpenAt(state.current.y)
        })
        const offBlur = navigation.addListener("blur", () => {
            state.current.focused = false
        })
        return () => {
            offFocus()
            offBlur()
        }
    }, [navigation])
    return React.useCallback((y: number) => {
        state.current.y = y
        if (state.current.focused) navPillScrolled(y)
    }, [])
}
