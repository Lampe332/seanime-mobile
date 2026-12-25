import { atom } from "jotai"

// The local library's sheets on phones (scanner-modal, unmatched-file-manager, unknown-media-manager, ignored-file-manager of
// the web app kept these atoms in their .tsx containers).
export const scannerOpenAtom = atom(false)
export const scanningAtom = atom(false)
export const unmatchedFilesOpenAtom = atom(false)
export const unknownMediaOpenAtom = atom(false)
export const ignoredFilesOpenAtom = atom(false)

/** Android home: genres the "Currently watching" row is narrowed to (all must match). Kept for the session only. */
export const homeCurrentGenresAtom = atom<string[]>([])
