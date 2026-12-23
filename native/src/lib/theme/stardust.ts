import { atomWithStorage } from "@/lib/storage"
import type { AccentId } from "@/lib/theme/palette"

/** Set once the downloads secret was found (20 taps on the version row); it shows the Stardust accent in Settings. The key keeps its first number. */
export const STARDUST_KEY = "seanime-mobile-milestone-1000"
export const STARDUST_ACCENT: AccentId = "custom:#f2b33d"
export const stardustUnlockedAtom = atomWithStorage<boolean>(STARDUST_KEY, false)
