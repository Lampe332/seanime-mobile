import { atom } from "jotai"
import { atomWithStorage } from "@/lib/storage"
import type { AccentId } from "@/lib/theme/palette"

/** Set once the snow on Home's bar was stirred up for the first time; the color stays from then on */
export const FIRST_SNOW_KEY = "seanime-mobile-first-snow"

/** Ice blue. An own color like any other, so it syncs and an older app draws it too. */
export const FIRST_SNOW_ACCENT: AccentId = "custom:#8ad8ff"

export const firstSnowUnlockedAtom = atomWithStorage<boolean>(FIRST_SNOW_KEY, false)

/** Counts the taps on Home's entry while Home is in front (the main layout); not stored */
export const homeTapAtom = atom(0)
