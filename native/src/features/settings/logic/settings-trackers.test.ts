import type { TrackerOverview, TrackerServiceStatus } from "@/api/hooks/trackers.hooks"
import { typedAddress, devicePollMs, deviceFailureOf, disconnectText, mdblistAllowance, mdblistItemNote, mdblistKind, mdblistRank, mdblistRatingLine, mdblistSearchHref, shownTrackers, trackerRowState, trackerSwitchesShown } from "@/features/settings/logic/settings-trackers"
import { describe, expect, it } from "vitest"

const status = (patch: Partial<TrackerServiceStatus>): TrackerServiceStatus => ({
    service: "simkl", available: true, connected: false, signedOut: false, username: null, sendAuto: false, sendManual: false, waiting: 0, gaveUp: 0, ...patch,
})

describe("settings trackers", () => {
    it("shows Trakt, SIMKL and MDBList in that order", () => {
        const overview = { services: [status({ service: "mdblist" }), { ...status({}), service: "letterboxd" }, status({}), status({ service: "trakt" })] } as unknown as TrackerOverview
        expect(shownTrackers(overview).map(row => row.service)).toEqual(["trakt", "simkl", "mdblist"])
    })

    it("calls a service without adapter not available, also before the core answered", () => {
        expect(trackerRowState(status({ available: false }))).toBe("unavailable")
        expect(shownTrackers(undefined).map(trackerRowState)).toEqual(["unavailable", "unavailable", "unavailable"])
        expect(trackerSwitchesShown(status({ available: false }))).toBe(false)
    })

    it("keeps both switches off by default", () => {
        for (const row of shownTrackers({ services: [] })) {
            expect(row.sendAuto).toBe(false)
            expect(row.sendManual).toBe(false)
        }
    })

    it("tells connected, signed out and not connected apart", () => {
        expect(trackerRowState(status({ connected: true }))).toBe("connected")
        expect(trackerRowState(status({ signedOut: true }))).toBe("signedOut")
        expect(trackerRowState(status({}))).toBe("notConnected")
        expect(trackerSwitchesShown(status({ signedOut: true }))).toBe(true)
        expect(trackerSwitchesShown(status({}))).toBe(false)
    })

    it("checks the code at the service's pace and reads the core's failures", () => {
        expect(devicePollMs(5)).toBe(5000)
        expect(devicePollMs(0)).toBe(2000)
        expect(deviceFailureOf({ response: { status: 409 } })).toBe("unavailable")
        expect(deviceFailureOf({ response: { status: 410 } })).toBe("expired")
        expect(deviceFailureOf(new Error("offline"))).toBe("unreachable")
    })

    it("writes MDBList's ratings in a fixed order and the app's number format", () => {
        const ratings = [
            { source: "letterboxd", value: 4.46 },
            { source: "tmdb", value: 81 },
            { source: "imdb", value: 8.9 },
            { source: "tomatoes", value: 100 },
            { source: "metacritic", value: 0 },
        ]
        expect(mdblistRatingLine(ratings, "en")).toBe("IMDb 8.9 · Rotten Tomatoes 100% · Letterboxd 4.5")
        expect(mdblistRatingLine(ratings, "de")).toBe("IMDb 8,9 · Rotten Tomatoes 100% · Letterboxd 4,5")
        expect(mdblistRatingLine([], "en")).toBe("")
    })

    it("tells the key's allowance or that it was refused", () => {
        const t = (en: string) => en
        expect(mdblistAllowance(t, { hasKey: true, valid: true, limits: { requests: 1000, used: 12 } })).toBe("12 of 1000 requests used today")
        expect(mdblistAllowance(t, { hasKey: true, valid: false, limits: null })).toBe("This key was not accepted.")
        expect(mdblistAllowance(t, { hasKey: true, valid: null, limits: null })).toBeUndefined()
        expect(mdblistAllowance(t, undefined)).toBeUndefined()
    })
})

describe("the Disconnect question", () => {
    const german = (_en: string, de: string) => de
    it("says MDBList is only read from, SIMKL is sent to", () => {
        expect(disconnectText(german, "mdblist")).toBe("Die App lädt dann keine Bewertungen und Listen mehr von MDBList. Dein Schlüssel wird von diesem Gerät entfernt.")
        expect(disconnectText(german, "simkl")).toBe("Diese App sendet dann nichts mehr an SIMKL. Deine Liste dort bleibt, wie sie ist.")
    })
})

describe("MDBList list titles", () => {
    const t = (en: string) => en
    const de = (_en: string, german: string) => german

    it("names movies and series and nothing else", () => {
        expect(mdblistKind(t, "movie")).toBe("Movie")
        expect(mdblistKind(de, "show")).toBe("Serie")
        expect(mdblistKind(t, "episode")).toBeNull()
        expect(mdblistKind(t, null)).toBeNull()
    })

    it("joins year and type, leaving out what is unknown", () => {
        expect(mdblistItemNote(t, { year: 2019, mediatype: "show" })).toBe("2019, Series")
        expect(mdblistItemNote(t, { year: null, mediatype: "movie" })).toBe("Movie")
        expect(mdblistItemNote(t, { year: 0, mediatype: null })).toBe("")
    })

    it("shows a rank only when MDBList gave one", () => {
        expect(mdblistRank(3)).toBe("3")
        expect(mdblistRank(null)).toBe("")
        expect(mdblistRank(0)).toBe("")
        expect(mdblistRank(Number.NaN)).toBe("")
    })

    it("opens the search with the title typed in", () => {
        expect(mdblistSearchHref(" Frieren: Beyond Journey's End ", 5)).toBe("/search?q=Frieren%3A%20Beyond%20Journey's%20End&at=5")
        expect(mdblistSearchHref("A & B", 1)).toBe("/search?q=A%20%26%20B&at=1")
    })
})

describe("typedAddress", () => {
    it("drops the scheme, www and the trailing slash, keeps the path with the code", () => {
        expect(typedAddress("https://simkl.com/pin")).toBe("simkl.com/pin")
        expect(typedAddress("https://simkl.com/pin/AB12/")).toBe("simkl.com/pin/AB12")
        expect(typedAddress(" http://www.trakt.tv/activate ")).toBe("trakt.tv/activate")
    })
})
