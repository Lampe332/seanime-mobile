import { START_ANIMATION_KEY, START_SOUND_KEY } from "@/lib/start-intro/start-intro"
import { atomWithStorage } from "@/lib/storage"
import { atom } from "jotai"

/**
 * The intro video on a cold start (settings → Appearance → Screen), only on this device. The video reads the stored value
 * itself before the first render (components/shared/start-intro.tsx); a change counts from the next start.
 */
export const startAnimationAtom = atomWithStorage<boolean>(START_ANIMATION_KEY, true)

/** The intro video's sound (settings → Appearance → Screen, below the animation's switch), only on this device */
export const startSoundAtom = atomWithStorage<boolean>(START_SOUND_KEY, true)

/** Set once this start's intro is gone, or at once when none plays (components/shared/start-intro.tsx); not stored */
export const introOverAtom = atom(false)
