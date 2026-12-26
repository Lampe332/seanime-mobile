import { accessProblem, androidUserId, type FolderPickProblem, treeUriToPath } from "@/lib/files/folder-path"
import * as Application from "expo-application"
import { Directory, Paths } from "expo-file-system"
import * as IntentLauncher from "expo-intent-launcher"
import { PermissionsAndroid, Platform } from "react-native"
import DeviceFacts from "../../../modules/core-download"

/*
 * "Choose folder" for the library and manga folders. The core reads plain paths, so it needs "All files access": the app
 * opens Android's screen for it, checks again on return, then opens the folder picker and turns its URI into a path.
 */

type FolderPickResult = { path: string } | { problem: FolderPickProblem }

const needsAllFiles = () => Platform.OS === "android" && Number(Platform.Version) >= 30

const folderAccess = (path: string) => DeviceFacts.folderAccess(path).catch(() => null)

async function openAllFilesSettings() {
    try {
        await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
            { data: `package:${Application.applicationId}` })
        return true
    }
    catch {
        // some systems only have the list of all apps
        try {
            await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.MANAGE_ALL_FILES_ACCESS_PERMISSION)
            return true
        }
        catch {
            return false
        }
    }
}

/** True when the app may read shared storage; asks for it first (Android 11+: system screen, older: permission). */
async function ensureFileAccess(storage: string) {
    if (Platform.OS !== "android") return true
    if (!needsAllFiles()) {
        const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE).catch(() => null)
        return result === PermissionsAndroid.RESULTS.GRANTED
    }
    if ((await folderAccess(storage))?.allFilesAccess) return true
    // the promise settles when the user comes back from the settings screen
    if (!(await openAllFilesSettings())) return false
    return !!(await folderAccess(storage))?.allFilesAccess
}

export async function pickFolder(): Promise<FolderPickResult> {
    const userId = androidUserId(Paths.document.uri)
    if (!(await ensureFileAccess(`/storage/emulated/${userId}`))) return { problem: "permission" }
    let uri: string
    try {
        uri = (await Directory.pickDirectoryAsync()).uri
    }
    catch (error) {
        return { problem: (error as { code?: string } | null)?.code === "ERR_PICKER_CANCELLED" ? "cancelled" : "unavailable" }
    }
    const path = treeUriToPath(uri, userId)
    if (!path) return { problem: "not-local" }
    const problem = accessProblem(await folderAccess(path), needsAllFiles())
    return problem ? { problem } : { path }
}
