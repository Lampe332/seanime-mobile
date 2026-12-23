import type { Locale } from "date-fns"
import { format } from "date-fns/format"
import { ar } from "date-fns/locale/ar"
import { de } from "date-fns/locale/de"
import { es } from "date-fns/locale/es"
import { fr } from "date-fns/locale/fr"
import { id } from "date-fns/locale/id"
import { it } from "date-fns/locale/it"
import { ja } from "date-fns/locale/ja"
import { ko } from "date-fns/locale/ko"
import { pl } from "date-fns/locale/pl"
import { ptBR } from "date-fns/locale/pt-BR"
import { ru } from "date-fns/locale/ru"
import { th } from "date-fns/locale/th"
import { tr } from "date-fns/locale/tr"
import { vi } from "date-fns/locale/vi"
import { zhCN } from "date-fns/locale/zh-CN"
import { createElement, Fragment, type ReactNode } from "react"

/** The locale tag of each app language, for the few places that still hand one to a native API. */
const LOCALE_TAGS: Record<string, string> = {
    "en": "en-US",
    "de": "de-DE",
    "es": "es",
    "ru": "ru-RU",
    "zh-Hans": "zh-CN",
    "pt-BR": "pt-BR",
    "fr": "fr-FR",
    "ja": "ja-JP",
    "ko": "ko-KR",
    "it": "it-IT",
    "pl": "pl-PL",
    "tr": "tr-TR",
    "id": "id-ID",
    "vi": "vi-VN",
    "th": "th-TH",
    "ar": "ar",
}

const DATE_FNS_LOCALES: Record<string, Locale> = { de, es, ru, "zh-Hans": zhCN, "pt-BR": ptBR, fr, ja, ko, it, pl, tr, id, vi, th, ar }

/** The language for an Intl formatter: Arabic with the digits 1, 2, 3, which some Android versions replace by their own. */
export function intlLanguage(language: string): string {
    return language === "ar" ? "ar-u-nu-latn" : language
}

export function localeTag(language: string): string {
    return LOCALE_TAGS[language] ?? "en-US"
}

/** date-fns options with the language's locale (English needs none), for formatDistance and the like. */
export function dateFnsLocale(language: string): { locale?: Locale } {
    const locale = DATE_FNS_LOCALES[language]
    return locale ? { locale } : {}
}

/** Pattern order of DATE_PATTERNS. */
const LANGUAGES = ["en", "de", "es", "ru", "zh-Hans", "pt-BR", "fr", "ja", "ko", "it", "pl", "tr", "id", "vi", "th", "ar"]

/**
 * The date forms of the app, one fixed date-fns pattern per language, taken from what CLDR (Intl in Node) writes for the
 * same fields. No Intl: Hermes on Android formatted zh-CN in the phone's own language ("November 2026" on a German phone).
 * date-fns writes the Gregorian year in Thai and the digits 1, 2, 3 in Arabic; \u060c is the Arabic comma.
 */
const DATE_PATTERNS = {
    /** "Friday, October 23", "10月23日星期五", "10월 23일 금요일" */
    weekdayDayMonth: ["EEEE, MMMM d", "EEEE, d. MMMM", "EEEE, d 'de' MMMM", "EEEE, d MMMM", "M月d日EEEE", "EEEE, d 'de' MMMM", "EEEE d MMMM", "M月d日EEEE", "MMMM d일 EEEE",
        "EEEE d MMMM", "EEEE, d MMMM", "d MMMM EEEE", "EEEE, d MMMM", "EEEE, d 'tháng' M", "'วัน'EEEE'ที่' d MMMM", "EEEE\u060c d MMMM"],
    /** "Friday, 23 Oct", "sexta-feira, 23 de out" */
    weekdayDayShortMonth: ["EEEE, d MMM", "EEEE, d. MMM", "EEEE, d MMM", "EEEE, d MMM", "M月d日EEEE", "EEEE, d 'de' MMM", "EEEE d MMM", "M月d日EEEE", "MMM d일 EEEE",
        "EEEE d MMM", "EEEE, d MMM", "d MMM EEEE", "EEEE, d MMM", "EEEE, d MMM", "'วัน'EEEE'ที่' d MMM", "EEEE\u060c d MMM"],
    /** "Oct 23", "23 окт." */
    dayShortMonth: ["MMM d", "d. MMM", "d MMM", "d MMM", "M月d日", "d 'de' MMM", "d MMM", "M月d日", "MMM d일",
        "d MMM", "d MMM", "d MMM", "d MMM", "d MMM", "d MMM", "d MMM"],
    /** "Fri, Oct 23", "10月23日(金)" */
    shortDay: ["EEE, MMM d", "EEE, d. MMM", "EEE, d MMM", "EEEEEE, d MMM", "M月d日EEE", "EEEEEE, d 'de' MMM", "EEE d MMM", "M月d日(EEE)", "MMM d일 (EEE)",
        "EEE d MMM", "EEE, d MMM", "d MMM EEE", "EEE, d MMM", "EEE, d MMM", "EEE d MMM", "EEEE\u060c d MMM"],
    /** "Fri, Oct 23, 2026", "2026年10月23日周五" */
    shortDayYear: ["EEE, MMM d, yyyy", "EEE, d. MMM yyyy", "EEE, d MMM yyyy", "EEEEEE, d MMM yyyy 'г'.", "yyyy年M月d日EEE", "EEEEEE, d 'de' MMM 'de' yyyy", "EEE d MMM yyyy", "yyyy年M月d日(EEE)", "yyyy년 MMM d일 (EEE)",
        "EEE d MMM yyyy", "EEE, d MMM yyyy", "d MMM yyyy EEE", "EEE, d MMM yyyy", "EEE, d MMM, yyyy", "EEE d MMM yyyy", "EEEE\u060c d MMM yyyy"],
    /** A short weekday: "Fri", "пт", "周五" (Russian and Portuguese take date-fns' shortest form, their EEE is longer) */
    weekday: ["EEE", "EEE", "EEE", "EEEEEE", "EEE", "EEEEEE", "EEE", "EEE", "EEE",
        "EEE", "EEE", "EEE", "EEE", "EEE", "EEE", "EEEE"],
    /** "Friday 23", "23日星期五" */
    weekdayDay: ["EEEE d", "EEEE d", "EEEE d", "EEEE, d", "d日EEEE", "EEEE, d", "EEEE d", "d日EEEE", "d일 EEEE",
        "EEEE d", "EEEE, d", "d EEEE", "EEEE, d", "EEEE, 'ngày' d", "'วัน'EEEE'ที่' d", "EEEE\u060c d"],
    /** The month on its own: "October", "октябрь", "十月" */
    month: ["MMMM", "MMMM", "LLLL", "LLLL", "LLLL", "LLLL", "LLLL", "LLLL", "LLLL",
        "LLLL", "LLLL", "LLLL", "LLLL", "'Tháng' M", "LLLL", "LLLL"],
    /** "October 2026", "octubre de 2026", "2026年10月" */
    monthYear: ["MMMM yyyy", "MMMM yyyy", "LLLL 'de' yyyy", "LLLL yyyy 'г'.", "yyyy年M月", "LLLL 'de' yyyy", "LLLL yyyy", "yyyy年M月", "yyyy년 LLLL",
        "LLLL yyyy", "LLLL yyyy", "LLLL yyyy", "LLLL yyyy", "'tháng' M 'năm' yyyy", "LLLL yyyy", "LLLL yyyy"],
    /** "10/23/2026", "23.10.2026", "2026/10/23", "2026. 10. 23." */
    numeric: ["M/d/yyyy", "d.M.yyyy", "d/M/yyyy", "dd.MM.yyyy", "yyyy/M/d", "dd/MM/yyyy", "dd/MM/yyyy", "yyyy/M/d", "yyyy. M. d.",
        "dd/MM/yyyy", "d.MM.yyyy", "dd.MM.yyyy", "d/M/yyyy", "d/M/yyyy", "d/M/yyyy", "d/M/yyyy"],
    /** "6:30 PM", "18:30" */
    time: ["h:mm a", "HH:mm", "HH:mm", "HH:mm", "HH:mm", "HH:mm", "HH:mm", "HH:mm", "HH:mm",
        "HH:mm", "HH:mm", "HH:mm", "HH.mm", "HH:mm", "HH:mm", "h:mm a"],
    /** "10/23/2026, 6:30 PM", "2026/10/23 18:30" */
    dateTime: ["M/d/yyyy, h:mm a", "d.M.yyyy, HH:mm", "d/M/yyyy, HH:mm", "dd.MM.yyyy, HH:mm", "yyyy/M/d HH:mm", "dd/MM/yyyy, HH:mm", "dd/MM/yyyy HH:mm", "yyyy/M/d HH:mm", "yyyy. M. d. HH:mm",
        "dd/MM/yyyy, HH:mm", "d.MM.yyyy, HH:mm", "dd.MM.yyyy HH:mm", "d/M/yyyy, HH.mm", "HH:mm d/M/yyyy", "d/M/yyyy HH:mm", "d/M/yyyy\u060c h:mm a"],
} satisfies Record<string, string[]>

export type DateStyle = keyof typeof DATE_PATTERNS

/** A date in the app language, in one of the app's date forms; English for an unknown language. */
export function formatDate(date: Date, language: string, style: DateStyle): string {
    const index = Math.max(0, LANGUAGES.indexOf(language))
    return format(date, DATE_PATTERNS[style][index], dateFnsLocale(LANGUAGES[index]))
}

/** A clock time: "6:30 PM" in English, "6:30 م" in Arabic, "18.30" in Indonesian, "18:30" in the other languages. */
export function formatTime(date: Date, language: string): string {
    return formatDate(date, language, "time")
}

/** Where the short weekday is too wide for a column of a week: "T2" for "Thứ 2", "اثنين" for "الاثنين" */
const COLUMN_WEEKDAYS: Record<string, string> = { vi: "EEEEE", ar: "EEE" }

/** Short weekday names from Monday to Sunday, without a trailing dot ("Mo", "lun", "пн", "周一", "月"). */
export function weekdayNames(language: string): string[] {
    if (language === "de") return "Mo Di Mi Do Fr Sa So".split(" ")
    if (!LANGUAGES.includes(language) || language === "en") return "Mo Tu We Th Fr Sa Su".split(" ")
    // 2024-01-01 was a Monday
    const pattern = COLUMN_WEEKDAYS[language] ?? DATE_PATTERNS.weekday[LANGUAGES.indexOf(language)]
    return Array.from({ length: 7 }, (_, i) => format(new Date(2024, 0, 1 + i), pattern, dateFnsLocale(language)).replace(/\.$/, ""))
}

/** A number with a unit or a sign ("137 MB", "48+") inside Arabic text: kept left to right, it came out as "MB 137" and "+48" (V2-8) */
export function numberRun(text: string, language: string): string {
    return language === "ar" ? `\u2066${text}\u2069` : text
}

/** Thousands and decimal separator of each language, as CLDR has them (FOUR_DIGITS_PLAIN: grouped from five digits on). */
const NUMBER_SEPARATORS: Record<string, [string, string]> = {
    "de": [".", ","],
    "es": [".", ","],
    "ru": [" ", ","],
    "pt-BR": [".", ","],
    "fr": [" ", ","],
    "it": [".", ","],
    "pl": [" ", ","],
    "tr": [".", ","],
    "id": [".", ","],
    "vi": [".", ","],
}
const FOUR_DIGITS_PLAIN = ["es", "it", "pl"]

/**
 * A number in the language's own writing, rounded to at most `digits` decimals: "1,234.5", "1.234,5", "1 234,5".
 * Own code instead of toLocaleString: Hermes may format with the phone's language instead of the one asked for.
 */
export function formatNumber(value: number, language: string, digits = 0): string {
    const [group, decimal] = NUMBER_SEPARATORS[language] ?? [",", "."]
    const negative = value < 0
    const [whole, fraction = ""] = Math.abs(value).toFixed(digits).split(".")
    const trimmed = fraction.replace(/0+$/, "")
    const grouped = FOUR_DIGITS_PLAIN.includes(language) && whole.length <= 4 ? whole : whole.replace(/\B(?=(\d{3})+$)/g, group)
    return (negative ? "-" : "") + grouped + (trimmed ? decimal + trimmed : "")
}

/**
 * A translated sentence with {0}, {1}, … filled by React parts (a bold name, an icon), so every language puts them
 * where its grammar wants them: `fillParts(t("Tap {0} to watch.", "Tippe auf {0}, um zu schauen."), <B>…</B>)`.
 */
export function fillParts(text: string, ...parts: ReactNode[]): ReactNode[] {
    return text.split(/\{(\d+)\}/)
        .map((piece, i) => i % 2 === 0 ? piece : createElement(Fragment, { key: i }, parts[Number(piece)]))
        .filter(piece => piece !== "")
}

/** A size or speed as text ("6.2 GiB", "1.4 MB/s") in the app's number format ("6,2 GiB"); anything but a plain number and unit stays as it is */
export function localSize(formatted: string | undefined, language: string): string {
    const [, whole, fraction = "", unit] = /^(\d+)(?:\.(\d+))?\s*([A-Za-z]+(?:\/s)?)$/.exec(formatted?.trim() ?? "") ?? []
    if (!unit) return formatted ?? ""
    return numberRun(`${formatNumber(Number(`${whole}.${fraction || 0}`), language, fraction.length)} ${unit}`, language)
}
