import { START_ANIMATION_KEY } from "@/lib/start-intro/start-intro"
import { atomWithStorage } from "@/lib/storage"

/**
 * The logo film on a cold start (settings → Appearance → Screen), only on this device. The film reads the stored value
 * itself before the first render (components/shared/start-intro.tsx); a change counts from the next start.
 */
export const startAnimationAtom = atomWithStorage<boolean>(START_ANIMATION_KEY, true)
