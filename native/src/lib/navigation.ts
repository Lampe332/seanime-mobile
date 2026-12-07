import { useIsSimulatedUser } from "@/main/_hooks/use-server-status"
import { usePagePreview } from "@/lib/page-preview"
import { preloadMediaEntry } from "@/lib/entry-preloader"
import { __navigationPreloadModeAtom, isNavigationPreloadingEnabled } from "@/lib/navigation-preload-settings"
import { type Href, useGlobalSearchParams, usePathname as useRouterPathname, useRouter as useExpoRouter } from "expo-router"
import { useAtomValue } from "jotai/react"
import React, { useMemo } from "react"

/**
 * The web app's router wrapper (TanStack Router) on Expo Router, with the same push/replace/back API and the same entry
 * preloading. Paths keep the web app's shape ("/entry?id=1"); Expo Router parses the query into the screen's params.
 * The web version scrolled the window to the top after a push: every native screen starts at its own top.
 */
/*
 * The current path for "?" hrefs, read when a link is followed instead of subscribed to: useRouter is in every page and
 * many of their rows, and a subscription re-rendered every mounted page on each tab switch (r5c S22: Discover 60-75 ms,
 * Home 16-50, My Lists ~20 of the 230-275 ms before the incoming page's fade could start). Set by PathnameTracker.
 */
let currentPathname = "/"

/** Keeps currentPathname in step with the router; one leaf in the root layout, so a navigation re-renders only it */
export function PathnameTracker() {
    const pathname = useRouterPathname()
    React.useLayoutEffect(() => {
        currentPathname = pathname
    }, [pathname])
    return null
}

export function useRouter() {
    const router = useExpoRouter()
    const navigationPreloadMode = useAtomValue(__navigationPreloadModeAtom)
    const isSimulatedUser = useIsSimulatedUser()
    // R22: a page in Settings → UI's live preview never navigates
    const preview = usePagePreview()

    const handleNavigation = (href: string, method: "push" | "replace") => {
        if (preview) return
        // if href starts with "?", it targets the current screen
        const target = href.startsWith("?") ? currentPathname + href : href

        if (isNavigationPreloadingEnabled(navigationPreloadMode, isSimulatedUser)) {
            preloadMediaEntry(target)
        }

        // Paths come from the web app's string routes; Expo Router checks them at runtime (unknown → its not-found screen)
        const route = target as Href
        if (method === "replace") router.replace(route)
        else router.push(route)
    }

    return {
        push: (href: string, _options?: { resetScroll?: boolean; scroll?: boolean }) => handleNavigation(href, "push"),
        replace: (href: string, _options?: { resetScroll?: boolean; scroll?: boolean }) => handleNavigation(href, "replace"),
        back: () => { if (!preview) router.back() },
        canGoBack: () => !preview && router.canGoBack(),
    }
}

export function usePathname() {
    const pathname = useRouterPathname()
    const preview = usePagePreview()
    return preview ? preview.pathname : pathname
}

export function useSearchParams() {
    const search = useGlobalSearchParams()

    return useMemo(() => {
        const params = new Map<string, string>()
        Object.entries(search).forEach(([key, value]) => {
            if (value === undefined || value === null) return
            params.set(key, Array.isArray(value) ? value.join(",") : String(value))
        })
        return params
    }, [search])
}
