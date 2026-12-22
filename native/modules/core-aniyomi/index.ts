// geschrieben nach: Aniyomi-Plan 10.1/10.2; Expo Modules API (requireOptionalNativeModule)
import { requireOptionalNativeModule } from "expo"

/** One answer of the host to `call`: either json/filePath (done) or kind/message (failed). */
export type CoreAniyomiCallResult = { kind?: string; message?: string; json?: string | null; filePath?: string | null }

/**
 * The extension host in the process `:aniyomi` (android/), bound on the first call. `load` answers with the JSON list
 * of the extension's sources, or with a JSON object `{ kind, message }` when it failed (also "timeout", after 45 s).
 */
export type CoreAniyomiNative = {
    load(apkPath: string, expectedPkg: string, pinnedFingerprint: string): Promise<string>
    call(callId: string, sourceId: string, method: string, argsJson: string, timeoutMs: number): Promise<CoreAniyomiCallResult>
    cancel(callId: string): Promise<void>
    unload(pkg: string): Promise<void>
    /** JSON { pkg, versionCode, versionName, fingerprint } of an extension APK, read without installing it */
    inspect(path: string): Promise<string>
    /** JSON { pkg, versionCode, fingerprint, path }: pin check, then a read-only copy in the app's own files; failure { kind: "untrusted" } */
    install(path: string, expectedPkg: string, pinnedFingerprint: string): Promise<string>
    /** unloads the package, then deletes its read-only copies in the app's own files; the number of files deleted */
    removeCopy(pkg: string): Promise<number>
}

/** null in a build without the module */
export default requireOptionalNativeModule<CoreAniyomiNative>("CoreAniyomi")
