import { useNavigationContainerRef } from "expo-router"
import React from "react"
import { oncePerPage } from "@/lib/nav/page-trail"

type NavState = { key: string, type?: string, index?: number, routes: readonly { state?: NavState }[], history?: readonly { key?: string, params?: object }[] }

/** The state of the app's one tab navigator inside the root state */
function tabState(state: NavState | undefined): NavState | undefined {
    if (!state || state.type === "tab") return state
    return tabState(state.routes[state.index ?? 0]?.state)
}

/** After each change of the page: one without an id stays in the tab history only with this visit (page-trail.ts) */
export function useTidyHistory(pathname: string) {
    const container = useNavigationContainerRef()
    React.useEffect(() => {
        // after the page's own effects: Settings takes its `?tab=` out of the address there, and a state read before that
        // put it back for good (More > Settings then kept the area left open last)
        setTimeout(() => {
            const tabs = tabState(container.getRootState() as unknown as NavState | undefined)
            const history = tabs?.history && oncePerPage(tabs.history)
            if (tabs && history) container.dispatch({ type: "RESET", payload: { ...tabs, history }, target: tabs.key })
        })
    }, [pathname, container])
}
