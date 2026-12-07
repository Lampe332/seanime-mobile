import { useNavigation } from "expo-router"
import React from "react"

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
