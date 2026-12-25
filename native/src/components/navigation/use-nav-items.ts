import { useAllNavItems } from "@/lib/nav/nav-store"
import { sizes } from "@/lib/theme/tokens"
import React from "react"
import { useWindowDimensions } from "react-native"

/** The entries of the bottom bar (phone) and the rail (tablet), in order; their labels are storage keys, only the shown text follows the app language */
export function useNavItems() {
    const all = useAllNavItems()
    return React.useMemo(() => all.filter(item => item.placement === "nav"), [all])
}

/** Height the bar takes at the bottom of a phone screen (without the system inset); 60dp in landscape on a phone */
export function useNavBarHeight() {
    const { width, height } = useWindowDimensions()
    return width > height && height <= 600 ? sizes.navBarLandscape : sizes.navBar
}
