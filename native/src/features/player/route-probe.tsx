import { useGlobalSearchParams, usePathname } from "expo-router"
import React from "react"

export type RouteSnapshot = { pathname: string, id: string | undefined }

/** Follows the route for the player without re-rendering it: only this empty component renders on a navigation. */
export function RouteProbe({ intoRef }: { intoRef: React.RefObject<RouteSnapshot> }) {
    const pathname = usePathname()
    const { id } = useGlobalSearchParams<{ id?: string }>()
    React.useEffect(() => {
        intoRef.current = { pathname, id }
    }, [intoRef, pathname, id])
    return null
}
