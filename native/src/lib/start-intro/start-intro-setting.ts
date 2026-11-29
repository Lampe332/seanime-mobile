import { START_ANIMATION_KEY, START_SOUND_KEY } from "@/lib/start-intro/start-intro"
import { atomWithStorage } from "@/lib/storage"

/**
 * The logo film on a cold start (settings → Appearance → Screen), only on this device. The film reads the stored value
 * itself before the first render (components/shared/start-intro.tsx); a change counts from the next start.
 */
export const startAnimationAtom = atomWithStorage<boolean>(START_ANIMATION_KEY, true)

/** The short sound on the film's hit (settings → Appearance → Screen, below the animation's switch), only on this device */
export const startSoundAtom = atomWithStorage<boolean>(START_SOUND_KEY, true)
