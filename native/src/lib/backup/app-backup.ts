// geschrieben nach: Auftrag „Sichern + Wiederherstellen“ (15.11.2026), core/backup/backup.ts (Format) und lib/files/file-transfer.ts (Dateiauswahl, Teilen); kein Server-Quelltext

import { coreMakeBackup, coreRestoreBackup } from "@/api/client/core-switch"
import { type BackupFile, type BackupSummary, type RestoreMode, backupSummary, readBackup } from "@/core"
import { isDeviceKey, withoutDeviceKeys } from "@/lib/backup/app-backup-keys"
import { pickFiles, saveExport } from "@/lib/files/file-transfer"
import { storage, writeStoredValues } from "@/lib/storage"
import * as Application from "expo-application"
import { Directory, File, Paths } from "expo-file-system"

/*
 * The app's side of the backup: the preferences of its own store go in with the core's data, the file is saved in a
 * folder the user picks on the device (or handed to Android's share sheet: Drive, send), and a restore picks a file with
 * the system's document picker.
 * Before every restore the current state is written to one file in the app's own folder, so the last restore can be
 * undone. The app starts anew after a restore: its screens and caches read everything again.
 * The core's data and the app's preferences are two stores. A note says what is still to do, so that a restore Android
 * cut off in between is brought to its end at the next start (finishUnfinishedRestore).
 */

/** The app's own preferences without the device's keys (also the account sync's part) */
export function appPreferences(): Record<string, string> {
    const result: Record<string, string> = {}
    for (const key of storage.getAllKeys()) {
        if (isDeviceKey(key)) continue
        const value = storage.getString(key)
        if (value !== undefined) result[key] = value
    }
    return result
}

function backupFolderFile(name: string): File {
    const folder = new Directory(Paths.document, "backups")
    if (!folder.exists) folder.create({ intermediates: true })
    return new File(folder, name)
}

const safetyFile = () => backupFolderFile("before-restore.json")
const unfinishedFile = () => backupFolderFile("restore-unfinished.json")

/** Writes the whole text or leaves the file as it was */
async function writeWhole(file: File, text: string): Promise<void> {
    const part = new File(file.parentDirectory, `${file.name}.part`)
    try {
        part.write(text)
        await part.move(file, { overwrite: true })
    }
    catch (error) {
        discard(part)
        throw error
    }
}

/** Removes a half-written file; when even that fails, the error of the writing is still the one to tell */
function discard(file: File) {
    try {
        if (file.exists) file.delete()
    }
    catch {
        // stays behind
    }
}

async function makeBackupFile(): Promise<BackupFile> {
    return coreMakeBackup({ appVersion: Application.nativeApplicationVersion ?? "", preferences: appPreferences() })
}

/** Writes a backup and opens the share sheet with it */
export async function shareBackup(fileName: string): Promise<void> {
    const file = await makeBackupFile()
    await saveExport(JSON.stringify(file), fileName, "application/json")
}

/** Where Android's folder picker opens: Downloads on the device's own storage (a folder in it can be chosen or made) */
const DOWNLOADS_FOLDER = "content://com.android.externalstorage.documents/document/primary%3ADownload"

/**
 * Saves a backup on the device: the user picks a folder with Android's folder picker (Storage Access Framework), the
 * file goes in there under `fileName` (Android adds " (1)" when that name is taken). Returns the folder's and the
 * file's name, or null when the picker was cancelled.
 */
export async function saveBackupToDevice(fileName: string): Promise<{ folder: string, file: string } | null> {
    let folder: Directory
    try {
        folder = await Directory.pickDirectoryAsync(DOWNLOADS_FOLDER)
    }
    catch (error) {
        if (error instanceof Error && /cancel/i.test(error.message)) return null
        throw error
    }
    // made before the file exists: a backup that fails leaves no empty file behind, and neither does a full device
    const text = JSON.stringify(await makeBackupFile())
    const target = folder.createFile(fileName, "application/json")
    try {
        target.write(text)
    }
    catch (error) {
        discard(target)
        throw error
    }
    return { folder: folder.name, file: target.name }
}

/** Lets the user pick a backup; null when cancelled. Throws (with a readable message) when the file is no valid backup. */
export async function pickBackup(): Promise<{ file: BackupFile, summary: BackupSummary } | null> {
    const [picked] = await pickFiles({ type: ["application/json", "application/octet-stream", "text/plain"] })
    if (!picked) return null
    const file = readBackup(await new File(picked.uri).text())
    return { file, summary: backupSummary(file) }
}

/** The current state could not be written to the safety file, so nothing was restored and there is nothing to undo */
export class SafetyBackupError extends Error {
    constructor(cause: unknown) {
        super(cause instanceof Error ? cause.message : String(cause))
        this.name = "SafetyBackupError"
    }
}

/**
 * Restores a backup: the current state goes to the safety file first, then the app starts anew. When the safety file
 * cannot be written the restore does not start (SafetyBackupError). The restore itself is not one step: a failure
 * after the safety file may leave a part restored, which "Undo last restore" takes back; an app that was ended in
 * between brings it to its end at the next start.
 */
export async function restoreBackupFile(file: BackupFile, mode: RestoreMode): Promise<void> {
    try {
        await writeSafetyBackup()
        await writeUnfinished({ tries: 0, file, mode })
    }
    catch (error) {
        throw new SafetyBackupError(error)
    }
    try {
        const { preferences } = await coreRestoreBackup(file, mode, { preferences: appPreferences() })
        // not written: the note still names the whole restore, which the next start may do twice
        await writeUnfinished({ tries: 0, preferences }).catch(() => undefined)
        writeAppPreferences(preferences)
    }
    finally {
        discard(unfinishedFile())
    }
}

/** What is left of a running restore: all of it, or (the core's data are in) the app's preferences */
type Unfinished = { tries: number } & ({ file: BackupFile, mode: RestoreMode } | { preferences: Record<string, string> })

/** A restore that ends the app each time must not do so at every start */
const UNFINISHED_TRIES = 3

const writeUnfinished = (left: Unfinished) => writeWhole(unfinishedFile(), JSON.stringify(left))

/**
 * At the app's start: brings a restore to its end that was cut off (app ended, battery empty). The safety file stays
 * the state before that restore. True when something was restored: the screens have to read again.
 */
export async function finishUnfinishedRestore(): Promise<boolean> {
    try {
        const note = unfinishedFile()
        if (!note.exists) return false
        let left: Unfinished
        try {
            left = JSON.parse(await note.text()) as Unfinished
        }
        catch {
            discard(note)
            return false
        }
        if (!(left.tries < UNFINISHED_TRIES)) {
            discard(note)
            return false
        }
        await writeUnfinished({ ...left, tries: left.tries + 1 })
        const { preferences } = "preferences" in left ? left
            : await coreRestoreBackup(readBackup(JSON.stringify(left.file)), left.mode, { preferences: appPreferences() })
        writeAppPreferences(preferences)
        discard(note)
        return true
    }
    catch {
        // it cannot be done: trying again after the user went on would put the old state over what is new. The safety file
        // ("Undo last restore") stays; the note counts only for an app that was ended in between
        discard(unfinishedFile())
        return false
    }
}

/** The current state into the safety file ("Undo last restore"); also before an import from the account */
export async function writeSafetyBackup(): Promise<void> {
    const text = JSON.stringify(await makeBackupFile())
    // the last one stays whole until the new one is
    await writeWhole(safetyFile(), text)
}

/** Preferences from a backup or the account into the app's store; `removed`: keys the account's sync knows as removed */
export function writeAppPreferences(preferences: Record<string, string>, removed: string[] = []): void {
    // the device's own keys are never written from a file (app-backup-keys.ts); the app's backups do not hold them
    // the atoms that hold these keys read them again (storage.ts): the screens show the new values without a restart
    writeStoredValues(withoutDeviceKeys(preferences), removed.filter(key => !isDeviceKey(key)))
}

/** Whether a restore can be undone; a folder that cannot be read has nothing to undo */
export function hasSafetyBackup(): boolean {
    try {
        return safetyFile().exists
    }
    catch {
        return false
    }
}

/** The state before the last restore, or null when there was none */
export async function lastSafetyBackup(): Promise<{ file: BackupFile, summary: BackupSummary } | null> {
    const safety = safetyFile()
    if (!safety.exists) return null
    const file = readBackup(await safety.text())
    return { file, summary: backupSummary(file) }
}
