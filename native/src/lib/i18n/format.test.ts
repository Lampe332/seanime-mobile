import { isValidElement } from "react"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { dateFnsLocale, fillParts, formatDate, formatNumber, formatTime, intlLanguage, localeTag, weekdayNames } from "./format"

describe("formatDate", () => {
    const day = new Date(2026, 9, 23, 18, 30) // Friday

    // Hermes on Android formats zh-CN with the phone's language: the forms must not touch Intl at all
    beforeAll(() => {
        const broken = () => { throw new Error("Intl used") }
        vi.stubGlobal("Intl", undefined)
        vi.spyOn(Date.prototype, "toLocaleString").mockImplementation(broken)
        vi.spyOn(Date.prototype, "toLocaleDateString").mockImplementation(broken)
        vi.spyOn(Number.prototype, "toLocaleString").mockImplementation(broken)
    })
    afterAll(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    const rows: [string, Record<string, string>][] = [
        ["en", { weekdayDayMonth: "Friday, October 23", monthYear: "October 2026", month: "October", dayShortMonth: "Oct 23", shortDay: "Fri, Oct 23", numeric: "10/23/2026", time: "6:30 PM", dateTime: "10/23/2026, 6:30 PM" }],
        ["de", { weekdayDayMonth: "Freitag, 23. Oktober", monthYear: "Oktober 2026", month: "Oktober", dayShortMonth: "23. Okt.", shortDay: "Fr., 23. Okt.", numeric: "23.10.2026", time: "18:30", dateTime: "23.10.2026, 18:30" }],
        ["es", { weekdayDayMonth: "viernes, 23 de octubre", monthYear: "octubre de 2026", month: "octubre", dayShortMonth: "23 oct", shortDay: "vie, 23 oct", numeric: "23/10/2026", time: "18:30", dateTime: "23/10/2026, 18:30" }],
        ["ru", { weekdayDayMonth: "пятница, 23 октября", monthYear: "октябрь 2026 г.", month: "октябрь", dayShortMonth: "23 окт.", shortDay: "пт, 23 окт.", numeric: "23.10.2026", time: "18:30", dateTime: "23.10.2026, 18:30" }],
        ["zh-Hans", { weekdayDayMonth: "10月23日星期五", monthYear: "2026年10月", month: "十月", dayShortMonth: "10月23日", shortDay: "10月23日周五", numeric: "2026/10/23", time: "18:30", dateTime: "2026/10/23 18:30" }],
        ["pt-BR", { weekdayDayMonth: "sexta-feira, 23 de outubro", monthYear: "outubro de 2026", month: "outubro", dayShortMonth: "23 de out", shortDay: "sex, 23 de out", numeric: "23/10/2026", time: "18:30", dateTime: "23/10/2026, 18:30" }],
        ["fr", { weekdayDayMonth: "vendredi 23 octobre", monthYear: "octobre 2026", month: "octobre", dayShortMonth: "23 oct.", shortDay: "ven. 23 oct.", numeric: "23/10/2026", time: "18:30", dateTime: "23/10/2026 18:30" }],
        ["ja", { weekdayDayMonth: "10月23日金曜日", monthYear: "2026年10月", month: "10月", dayShortMonth: "10月23日", shortDay: "10月23日(金)", numeric: "2026/10/23", time: "18:30", dateTime: "2026/10/23 18:30" }],
        ["ko", { weekdayDayMonth: "10월 23일 금요일", monthYear: "2026년 10월", month: "10월", dayShortMonth: "10월 23일", shortDay: "10월 23일 (금)", numeric: "2026. 10. 23.", time: "18:30", dateTime: "2026. 10. 23. 18:30" }],
        ["it", { weekdayDayMonth: "venerdì 23 ottobre", weekdayDayShortMonth: "venerdì 23 ott", monthYear: "ottobre 2026", month: "ottobre", dayShortMonth: "23 ott", shortDay: "ven 23 ott", shortDayYear: "ven 23 ott 2026", weekday: "ven", weekdayDay: "venerdì 23", numeric: "23/10/2026", time: "18:30", dateTime: "23/10/2026, 18:30" }],
        ["pl", { weekdayDayMonth: "piątek, 23 października", weekdayDayShortMonth: "piątek, 23 paź", monthYear: "październik 2026", month: "październik", dayShortMonth: "23 paź", shortDay: "pt., 23 paź", shortDayYear: "pt., 23 paź 2026", weekday: "pt.", weekdayDay: "piątek, 23", numeric: "23.10.2026", time: "18:30", dateTime: "23.10.2026, 18:30" }],
        ["tr", { weekdayDayMonth: "23 Ekim Cuma", weekdayDayShortMonth: "23 Eki Cuma", monthYear: "Ekim 2026", month: "Ekim", dayShortMonth: "23 Eki", shortDay: "23 Eki Cum", shortDayYear: "23 Eki 2026 Cum", weekday: "Cum", weekdayDay: "23 Cuma", numeric: "23.10.2026", time: "18:30", dateTime: "23.10.2026 18:30" }],
        ["id", { weekdayDayMonth: "Jumat, 23 Oktober", weekdayDayShortMonth: "Jumat, 23 Okt", monthYear: "Oktober 2026", month: "Oktober", dayShortMonth: "23 Okt", shortDay: "Jum, 23 Okt", shortDayYear: "Jum, 23 Okt 2026", weekday: "Jum", weekdayDay: "Jumat, 23", numeric: "23/10/2026", time: "18.30", dateTime: "23/10/2026, 18.30" }],
        ["vi", { weekdayDayMonth: "Thứ Sáu, 23 tháng 10", weekdayDayShortMonth: "Thứ Sáu, 23 thg 10", monthYear: "tháng 10 năm 2026", month: "Tháng 10", dayShortMonth: "23 thg 10", shortDay: "Thứ 6, 23 thg 10", shortDayYear: "Thứ 6, 23 thg 10, 2026", weekday: "Thứ 6", weekdayDay: "Thứ Sáu, ngày 23", numeric: "23/10/2026", time: "18:30", dateTime: "18:30 23/10/2026" }],
        ["th", { weekdayDayMonth: "วันศุกร์ที่ 23 ตุลาคม", weekdayDayShortMonth: "วันศุกร์ที่ 23 ต.ค.", monthYear: "ตุลาคม 2026", month: "ตุลาคม", dayShortMonth: "23 ต.ค.", shortDay: "ศ. 23 ต.ค.", shortDayYear: "ศ. 23 ต.ค. 2026", weekday: "ศ.", weekdayDay: "วันศุกร์ที่ 23", numeric: "23/10/2026", time: "18:30", dateTime: "23/10/2026 18:30" }],
        ["ar", { weekdayDayMonth: "الجمعة، 23 أكتوبر", weekdayDayShortMonth: "الجمعة، 23 أكتوبر", monthYear: "أكتوبر 2026", month: "أكتوبر", dayShortMonth: "23 أكتوبر", shortDay: "الجمعة، 23 أكتوبر", shortDayYear: "الجمعة، 23 أكتوبر 2026", weekday: "الجمعة", weekdayDay: "الجمعة، 23", numeric: "23/10/2026", time: "6:30 م", dateTime: "23/10/2026، 6:30 م" }],
    ]

    it.each(rows)("writes every date form in %s without Intl", (language, expected) => {
        for (const [style, text] of Object.entries(expected)) expect(formatDate(day, language, style as never), style).toBe(text)
        expect(formatTime(day, language)).toBe(expected.time)
    })

    it("falls back to English for an unknown language", () => {
        expect(formatDate(day, "xx", "monthYear")).toBe("October 2026")
    })

    it("names the weekdays from Monday", () => {
        expect(weekdayNames("en")).toEqual(["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"])
        expect(weekdayNames("de")[6]).toBe("So")
        expect(weekdayNames("es")[0]).toBe("lun")
        expect(weekdayNames("ru")[0]).toBe("пн")
        expect(weekdayNames("zh-Hans")).toEqual(["周一", "周二", "周三", "周四", "周五", "周六", "周日"])
        expect(weekdayNames("fr")[4]).toBe("ven")
        expect(weekdayNames("ja")[0]).toBe("月")
        expect(weekdayNames("ko")).toEqual(["월", "화", "수", "목", "금", "토", "일"])
        expect(weekdayNames("it")).toEqual(["lun", "mar", "mer", "gio", "ven", "sab", "dom"])
        expect(weekdayNames("pl")).toEqual(["pon", "wt", "śr", "czw", "pt", "sob", "niedz"])
        expect(weekdayNames("tr")).toEqual(["Pzt", "Sal", "Çar", "Per", "Cum", "Cts", "Paz"])
        expect(weekdayNames("id")).toEqual(["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"])
        expect(weekdayNames("vi")).toEqual(["T2", "T3", "T4", "T5", "T6", "T7", "CN"])
        expect(weekdayNames("th")).toEqual(["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"])
        expect(weekdayNames("ar")).toEqual(["اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت", "أحد"])
    })

    it("writes numbers with each language's separators", () => {
        expect(formatNumber(1234567.5, "en", 1)).toBe("1,234,567.5")
        expect(formatNumber(1234567.5, "de", 1)).toBe("1.234.567,5")
        expect(formatNumber(1234, "es")).toBe("1234")
        expect(formatNumber(12345, "es")).toBe("12.345")
        expect(formatNumber(1234.56, "ru", 1)).toBe("1 234,6")
        expect(formatNumber(2000, "fr", 1)).toBe("2 000")
        expect(formatNumber(1234, "zh-Hans")).toBe("1,234")
        expect(formatNumber(-0.25, "pt-BR", 1)).toBe("-0,3")
    })

    it.each([
        ["it", "1.234.567,5", "1234"], ["pl", "1\u00a0234\u00a0567,5", "1234"], ["tr", "1.234.567,5", "1.234"], ["id", "1.234.567,5", "1.234"],
        ["vi", "1.234.567,5", "1.234"], ["th", "1,234,567.5", "1,234"], ["ar", "1,234,567.5", "1,234"],
    ])("writes numbers in %s", (language, long, short) => {
        expect(formatNumber(1234567.5, language, 1)).toBe(long)
        expect(formatNumber(1234, language)).toBe(short)
    })
})

describe("locales", () => {
    it("has a locale tag and date-fns locale per language", () => {
        expect(localeTag("zh-Hans")).toBe("zh-CN")
        expect(localeTag("ko")).toBe("ko-KR")
        expect(["it", "pl", "tr", "id", "vi", "th", "ar"].map(localeTag)).toEqual(["it-IT", "pl-PL", "tr-TR", "id-ID", "vi-VN", "th-TH", "ar"])
        expect(["it", "pl", "tr", "id", "vi", "th", "ar"].map(language => dateFnsLocale(language).locale?.code)).toEqual(["it", "pl", "tr", "id", "vi", "th", "ar"])
        expect(new Intl.NumberFormat(intlLanguage("ar")).format(8.9)).toBe("8.9")
        expect(intlLanguage("tr")).toBe("tr")
        expect(localeTag("xx")).toBe("en-US")
        expect(dateFnsLocale("en")).toEqual({})
        expect(dateFnsLocale("fr").locale?.code).toBe("fr")
    })
})

describe("fillParts", () => {
    it("puts each part where the sentence has its placeholder", () => {
        const parts = fillParts("Appuie sur {0}, puis sur {1}.", "A", "B")
        expect(parts.filter(part => typeof part === "string")).toEqual(["Appuie sur ", ", puis sur ", "."])
        expect(parts.filter(isValidElement)).toHaveLength(2)
        expect(fillParts("{0}をタップ", "X")).toHaveLength(2)
    })
})
