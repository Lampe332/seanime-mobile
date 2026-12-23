import { useFocusEffect, useIsFocused, useNavigation } from "expo-router"
import React from "react"
import { useCoverFlightPageBackSteps } from "@/components/shared/cover-flight"
import { useCloseOnBack } from "@/components/ui/core/back-handler"
import { pageLeft, pageShown, type PageVisit, titleDepth } from "@/lib/nav/page-trail"
import { useSetRouteParams } from "@/lib/route-params"

type PageState = { index: number, routes: readonly { params?: { id?: string } }[], history?: readonly { params?: object }[] }

/**
 * The titles shown on this page before the current one. A title opened from it (relations, recommendations) takes over the
 * same page with its id; Back goes back through them like the WebView's history did, then leaves the page as usual.
 * A page left for another one gets its trail back when Back returns to it (page-trail.ts, H2-1).
 */
export function usePageTrail(mediaId: string | null) {
    const navigation = useNavigation()
    const focused = useIsFocused()
    const setRouteParams = useSetRouteParams()
    const [trail, setTrail] = React.useState<string[]>([])
    const [shownId, setShownId] = React.useState(mediaId)
    const [backTo, setBackTo] = React.useState<string | null>(null)
    // only while the page is shown: a title opened from elsewhere later starts a new trail (the blur cleared shownId)
    if (focused && shownId !== mediaId) {
        setShownId(mediaId)
        if (mediaId === backTo) setBackTo(null)
        else if (shownId && mediaId) setTrail(list => [...list, shownId])
    }

    const visits = React.useRef<PageVisit[]>([])
    const shown = React.useRef({ id: mediaId, trail })
    React.useEffect(() => {
        shown.current = { id: mediaId, trail }
    }, [mediaId, trail])
    useFocusEffect(React.useCallback(() => {
        const state = navigation.getState() as unknown as PageState
        const depth = titleDepth(state.history)
        const opened = pageShown(visits.current, depth, state.routes[state.index]?.params?.id ?? null)
        visits.current = opened.visits
        setTrail(opened.trail)
        return () => {
            const { id, trail: before } = shown.current
            if (id) visits.current = pageLeft(visits.current, { depth, id, trail: before }, titleDepth((navigation.getState() as unknown as PageState).history))
            setTrail([])
            setBackTo(null)
            setShownId(null)
        }
    }, [navigation]))

    const trailBack = () => {
        const previous = trail[trail.length - 1]
        setTrail(list => list.slice(0, -1))
        setBackTo(previous)
        setRouteParams({ id: previous, tab: undefined })
    }
    // the cover flight's way back (registered later) lets these steps go first
    useCoverFlightPageBackSteps(trail.length > 0)
    useCloseOnBack(trail.length > 0, trailBack)
    return { trail, trailBack }
}
