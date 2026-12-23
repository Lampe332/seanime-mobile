import { describe, expect, it } from "vitest"
import { format } from "date-fns/format"
import { dateFnsLocale } from "@/lib/i18n/format"
import { formatAiringDistance } from "./date"

const german = dateFnsLocale("de")
const when = (at: Date, now: Date) => `${formatAiringDistance(at, german, now)} · ${format(at, "EEEE", german)}`

describe("formatAiringDistance", () => {
    it("counts calendar days, so the number fits the weekday (H2-3)", () => {
        // Wednesday 23.12.2026, 01:00; the episode airs on Sunday 03.01., 16:00: 11.6 days, eleven dates on
        expect(when(new Date(2027, 0, 3, 16), new Date(2026, 11, 23, 1))).toBe("in 11 Tagen · Sonntag")
        // late in the evening, aired early in the morning: 6.2 days, seven dates on
        expect(when(new Date(2026, 11, 30, 3), new Date(2026, 11, 23, 22))).toBe("in 7 Tagen · Mittwoch")
        // the same time of day
        expect(when(new Date(2026, 11, 25, 12), new Date(2026, 11, 23, 12))).toBe("in 2 Tagen · Freitag")
    })

    it("keeps hours under a day and a single day from there", () => {
        const now = new Date(2026, 11, 23, 12)
        expect(formatAiringDistance(new Date(2026, 11, 24, 9), german, now)).toBe("in etwa 21 Stunden")
        expect(formatAiringDistance(new Date(2026, 11, 24, 23), german, now)).toBe("in 1 Tag")
        expect(formatAiringDistance(new Date(2026, 11, 23, 12, 30), undefined, now)).toBe("in 30 minutes")
    })

    it("a clock change in between does not move the count, months and the past stay as they were", () => {
        expect(formatAiringDistance(new Date(2026, 2, 30, 1), german, new Date(2026, 2, 28, 23))).toBe("in 2 Tagen")
        expect(formatAiringDistance(new Date(2026, 5, 23, 12), german, new Date(2026, 2, 23, 12))).toBe("in 3 Monaten")
        expect(formatAiringDistance(new Date(2026, 11, 21, 12), german, new Date(2026, 11, 23, 12))).toBe("vor 2 Tagen")
    })
})
