// geschrieben nach: den Regeln in quality.ts (Wahl der Quelle und was ihr Name über die Höhe sagt); erfundene Werte, kein Server-Quelltext

import { describe, expect, it } from "vitest"
import { chooseSource, heightOf, sureQuality } from "./quality"

const source = (quality: string, type = "mp4", server = "First") => ({ server, quality, type, url: `https://cdn.example/${type}` })

describe("the quality of a source", () => {
    it("reads the height a label names, and only a height", () => {
        expect(["1080p", "Sub - 480p", "480P HLS", "1280x720", " 720 ", "1080p60", "Addon 5.1 2160p 1234 MB"].map(heightOf)).toEqual([1080, 480, 480, 720, 720, 1080, 2160])
        expect(["", "auto", "Default", "1234 MB", "S01E100"].map(heightOf)).toEqual([0, 0, 0, 0, 0])
    })

    it("takes label, height, auto, then the nearest height, of the wanted server when it has one", () => {
        const labels = (wanted: string, ...qualities: string[]) => chooseSource(qualities.map(quality => source(quality)), "First", wanted)?.quality
        expect(labels("480p", "Sub - 480p", "480p")).toBe("480p")
        expect(labels("480p", "auto", "Sub - 480p")).toBe("Sub - 480p")
        expect(labels("480p", "1080p", "auto")).toBe("auto")
        expect(labels("480p", "1080p", "360p", "240p")).toBe("360p")
        expect(labels("480p", "1080p", "720p")).toBe("720p")
        expect(labels("480p", "Stream")).toBe("Stream")
        expect(labels("Auto", "720p", "1080p")).toBe("720p")
        expect(labels("480p")).toBeUndefined()
        expect(chooseSource([source("480p", "mp4", "Second"), source("1080p")], "First", "480p")?.quality).toBe("1080p")
        expect(chooseSource([source("480p", "mp4", "Second")], "First", "480p")?.server).toBe("Second")
    })

    it("is sure only where the label tells what will be loaded", () => {
        expect(sureQuality([source("1080p")], "First", "480p")).toBe("1080p")
        expect(sureQuality([source("480p", "m3u8")], "First", "480p")).toBe("480p")
        // the address may hold a 480p stream as well
        expect(sureQuality([source("1080p", "m3u8")], "First", "480p")).toBeNull()
        expect(sureQuality([source("auto")], "First", "480p")).toBeNull()
        expect(sureQuality([], "First", "480p")).toBeNull()
    })
})
