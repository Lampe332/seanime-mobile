import { compareVersions, digestHex, sameVersion } from "./app-release-policy"
import { installed } from "./update-install-policy"

/** What the update notice reads (the web app's AppDownloadState, lib/app-updates.ts). */
export type AppDownloadStatus =
    "idle" | "downloading" | "verifying" | "complete" | "permission" | "confirmation" | "preparing" | "installing" | "failed" | "installed" | "error"

export type AppDownloadState = {
    status: AppDownloadStatus
    verified?: boolean, version?: string, fileName?: string, location?: string, bytes?: number, total?: number, sha256?: string, error?: string, message?: string
    /** SHA-256 of the corrected file this is about (same version number); an update to a higher version has none */
    correction?: string
}

/** The durable update transaction (AppUpdater.kt + UpdateInstaller.kt prefs "app_updater"). */
export type UpdateTransaction = {
    status: AppDownloadStatus
    version?: string
    fileName?: string
    /** expected bytes and "sha256:…" digest from the release asset (GitHub) */
    size?: number
    digest?: string
    /** the downloaded file, checked */
    sha256?: string
    bytes?: number
    total?: number
    /** installed versionCode when the installer opened, and when */
    fromCode?: number
    installStarted?: number
    /** a corrected file of the same version: SHA-256 of the installed file it replaces, and that installation's time */
    replaces?: string
    fromUpdate?: number
    successUnread?: boolean
    error?: string
}

/** An installer that did not come back within this time counts as cancelled (UpdateInstaller.reconcile). */
export const INSTALL_TIMEOUT_MS = 30 * 60 * 1000

/**
 * Only the installed package metadata completes an update: a higher versionCode than when the installer opened, with
 * the release's versionName. The APK's own versionCode is not readable without native code, so the target is "higher
 * than before" (see docs/NATIVE-UMBAU.md §9).
 */
export function reconcile(tx: UpdateTransaction, actualCode: number, actualVersion: string, now: number): UpdateTransaction {
    const before = tx.fromCode ?? -1
    if (before > 0 && installed(before, before + 1, actualCode) && !!tx.version && actualVersion === tx.version) {
        if (tx.status === "installed") return tx
        return { status: "installed", version: actualVersion, successUnread: true }
    }
    if ((tx.status === "installing" || tx.status === "confirmation") && now - (tx.installStarted ?? 0) > INSTALL_TIMEOUT_MS) {
        return { ...tx, status: "failed", error: "Installation interrupted or cancelled. Retry to install the verified APK." }
    }
    return tx
}

/** The transaction is about a corrected file of the version that is installed */
export function isCorrection(tx: UpdateTransaction, currentVersion: string): boolean {
    return !!tx.replaces && sameVersion(tx.version, currentVersion)
}

/** Android replaced the package after the installer had this file, with whatever result */
export function replacedSince(tx: UpdateTransaction, own: { updated: number } | null): boolean {
    return !!own && !!tx.fromUpdate && own.updated !== tx.fromUpdate
}

/**
 * The same for a corrected file, where version and versionCode stay: only the installed file itself completes it.
 * `own` is that file, null when it is not known for sure; then, and when it is neither the old nor the new one, the
 * transaction ends without an offer.
 */
export function reconcileCorrection(tx: UpdateTransaction, own: { sha256: string, updated: number } | null, now: number): UpdateTransaction {
    if (!own) return { status: "idle" }
    if (own.sha256 === tx.sha256) return tx.fromUpdate ? { status: "installed", version: tx.version, successUnread: true } : { status: "idle" }
    if (own.sha256 !== tx.replaces || replacedSince(tx, own)) return { status: "idle" }
    if ((tx.status === "installing" || tx.status === "confirmation") && now - (tx.installStarted ?? 0) > INSTALL_TIMEOUT_MS) {
        return { ...tx, status: "failed", error: "Installation interrupted or cancelled. Retry to install the verified APK." }
    }
    return tx
}

/**
 * A download that no request of this process runs: the app was ended while it downloaded or checked the file. Saved as
 * "downloading"/"verifying", it would block every later tap ("Update" returns the stale state), so it becomes an error
 * the notice offers to retry.
 */
export function interruptedDownload(tx: UpdateTransaction): UpdateTransaction {
    if (tx.status !== "downloading" && tx.status !== "verifying") return tx
    return { ...tx, status: "error", error: "Download interrupted. Try again." }
}

/** The state the notice shows; a finished or outdated transaction shows as idle. */
export function publicState(tx: UpdateTransaction, currentVersion: string): AppDownloadState {
    if (tx.status === "installed") return tx.successUnread ? { status: "installed", version: tx.version } : { status: "idle" }
    if (tx.status === "idle" || !tx.version || (compareVersions(tx.version, currentVersion) <= 0 && !isCorrection(tx, currentVersion))) return { status: "idle" }
    return {
        status: tx.status,
        verified: !!tx.sha256,
        version: tx.version,
        fileName: tx.fileName,
        bytes: tx.bytes,
        total: tx.total,
        sha256: tx.sha256,
        error: tx.error,
        ...(tx.replaces ? { correction: digestHex(tx.digest) } : undefined),
    }
}

export const MISSING_DIGEST = "GitHub gave no checksum for this APK, so it is not installed. Try again later."
export const DIGEST_MISMATCH = "APK checksum mismatch: the download was deleted and nothing was installed."

/** GitHub's own SHA-256 of a release asset ("sha256:<64 hex>"); without it the updater installs nothing. */
export function hasReleaseDigest(digest: string | undefined): boolean {
    return !!digestHex(digest)
}

/** A finished download is used only when it is complete and matches the expected size and GitHub's digest. */
export function checkDownload(size: number, digestHex: string, expectedSize: number, expectedDigest: string): string | null {
    if (!hasReleaseDigest(expectedDigest)) return MISSING_DIGEST
    if (size <= 0 || (expectedSize > 0 && size !== expectedSize)) return `Incomplete APK: ${size} / ${expectedSize} bytes`
    if (expectedDigest.toLowerCase() !== `sha256:${digestHex.toLowerCase()}`) return DIGEST_MISMATCH
    return null
}
