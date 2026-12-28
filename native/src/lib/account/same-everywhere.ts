import { SAME_EVERYWHERE_KEY } from "@/lib/backup/app-backup-keys"
import { atomWithStorage } from "@/lib/storage"

/**
 * "Everything the same on all devices" (settings → Account → Sync): the account's sync also carries what otherwise stays
 * with the device (app-backup-keys.ts SAME_EVERYWHERE_KEYS). Synced itself; the device it is turned on at leads.
 */
export const sameEverywhereAtom = atomWithStorage<boolean>(SAME_EVERYWHERE_KEY, false)

/** A setting's note without the sentence `onlyHere` ("Only on this device."), which is not true while the switch is on */
export function noteWithout(note: string, onlyHere: string): string | undefined {
    return note.split(onlyHere).map(part => part.trim()).filter(Boolean).join(" ") || undefined
}
