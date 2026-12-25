import type { Translate } from "@/lib/language/app-language"

/** The core's step of a running scan (core/library/scan.ts) in the app language; "" for a text it does not know. */
export function scanStatusText(status: string | undefined, t: Translate): string {
    const found = /^Found (\d+) video files?$/.exec(status ?? "")?.[1]
    if (found) return found === "1" ? t("1 video file found", "1 Videodatei gefunden") : t(`${found} video files found`, `${found} Videodateien gefunden`)
    switch (status) {
        case "Retrieving local files...": return t("Looking for files", "Dateien werden gesucht")
        case "Matching local files...": return t("Matching files", "Dateien werden zugeordnet")
        case "Saving local files...": return t("Saving files", "Dateien werden gespeichert")
        case "Scan completed": return t("Done", "Fertig")
        default: return ""
    }
}
