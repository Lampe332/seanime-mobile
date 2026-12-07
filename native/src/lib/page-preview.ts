import React from "react"

/*
 * R22: a real page rendered inside the live preview of Settings → UI. Inside it the router goes nowhere (useRouter in
 * lib/navigation.ts) and a page reads its route params from here instead of the route (the anime page's id).
 */
/** R22b: [pathname] is the shown page's path, so its head is the one of that page (Home a tab root: avatar, no Back) */
export type PagePreview = { params: Readonly<Record<string, string>>, pathname: string }

export const PagePreviewContext = React.createContext<PagePreview | null>(null)

/** Null outside the preview */
export function usePagePreview(): PagePreview | null {
    return React.useContext(PagePreviewContext)
}
