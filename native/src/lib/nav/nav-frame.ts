import { navBarShape } from "@/lib/nav/nav-pill"
import { usePart } from "@/lib/theme/use-ui-settings"

/*
 * Part "navigation-bar" (package 7), its one switch point: New floats the phone's bar as iOS 27's pill and the tablet's
 * rail as its sidebar. Read by the main layout (app/(main)/_layout.tsx) and by its copy around the pages in Settings → UI's
 * live preview (R22, ui-live-preview.tsx), so both always show the same bar.
 */
export function useNavBarNew(): boolean {
    return navBarShape(usePart("navigation-bar")) === "pill"
}
