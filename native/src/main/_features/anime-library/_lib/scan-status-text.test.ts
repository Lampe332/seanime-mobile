import { describe, expect, it } from "vitest"
import { scanStatusText } from "./scan-status-text"

const de = (_en: string, de: string) => de

describe("the running scan's step", () => {
    it("is worded in the app language, unknown texts stay away", () => {
        expect(scanStatusText("Retrieving local files...", de)).toBe("Dateien werden gesucht")
        expect(scanStatusText("Found 48 video files", de)).toBe("48 Videodateien gefunden")
        expect(scanStatusText("Found 1 video files", de)).toBe("1 Videodatei gefunden")
        expect(scanStatusText("Scan completed", de)).toBe("Fertig")
        expect(scanStatusText("Scanning...", de)).toBe("")
        expect(scanStatusText(undefined, de)).toBe("")
    })
})
