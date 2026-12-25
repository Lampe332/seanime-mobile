import type { Models_HomeItem } from "@/api/generated/types"
import { GENRES } from "@/main/search/_lib/anilist-names"
import { SEARCH_COUNTRIES } from "@/main/search/_lib/search-phone"
import type { Nullish } from "@/types/common"

type Choice = { value: string, label: string }
type Field = { label: string, name: string, type: "text" | "select" | "multi-select" | "number", options?: Choice[] }
type Schema = { name: string, schemaVersion: number, options?: Field[] }

export const DEFAULT_HOME_ITEMS: Models_HomeItem[] = [
    { id: "anime-continue-watching", type: "anime-continue-watching", schemaVersion: 1 },
    { id: "anime-library", type: "anime-library", schemaVersion: 2, options: { statuses: ["CURRENT", "PAUSED", "PLANNING", "COMPLETED", "DROPPED"] } },
    // below the user's own lists, so a short library does not end in an empty page
    { id: "home-trending", type: "anime-carousel", schemaVersion: 3, options: { sorting: "TRENDING_DESC" } },
]

const LIBRARY_SECTIONS = new Set([
    "anime-continue-watching",
    "anime-library",
    "anime-continue-watching-header",
    "local-anime-library",
    "local-anime-library-stats",
    "library-upcoming-episodes",
])

export function isAnimeLibraryItemsOnly(items: Nullish<Models_HomeItem[]>): boolean {
    return (items ?? []).every(item => LIBRARY_SECTIONS.has(item.type))
}

// The labels are the keys of the translations in home-section-info.ts.
const choices = (labels: Record<string, string>): Choice[] => Object.entries(labels).map(([value, label]) => ({ value, label }))
const text = (label: string, name: string): Field => ({ label, name, type: "text" })
const select = (label: string, name: string, options: Choice[]): Field => ({ label, name, type: "select", options })
const multiSelect = (label: string, name: string, options: Choice[]): Field => ({ label, name, type: "multi-select", options })
const statuses = (labels: Record<string, string>) => multiSelect("Statuses", "statuses", choices(labels))

/** What both carousels ask AniList for; `ofKind` are the fields only one of them has */
const carouselFields = (formats: Record<string, string>, ofKind: Field[] = []): Field[] => [
    text("Section title", "name"),
    select("Sort by", "sorting", choices({
        POPULARITY_DESC: "Most popular",
        TRENDING_DESC: "Trending",
        TITLE_ROMAJI_ASC: "Romaji title, A to Z",
        TITLE_ROMAJI_DESC: "Romaji title, Z to A",
        TITLE_ENGLISH_ASC: "English title, A to Z",
        TITLE_ENGLISH_DESC: "English title, Z to A",
        SCORE: "Score, lowest first",
        SCORE_DESC: "Score, highest first",
    })),
    multiSelect("Status", "status", choices({ RELEASING: "Releasing", FINISHED: "Finished", NOT_YET_RELEASED: "Not yet released" })),
    select("Format", "format", choices(formats)),
    multiSelect("Genres", "genres", GENRES.map(genre => ({ value: genre, label: genre }))),
    ...ofKind,
    { label: "Year", name: "year", type: "number" },
    select("Country of origin", "countryOfOrigin", SEARCH_COUNTRIES.map(({ value, en }) => ({ value, label: en }))),
]

/** Every section Home can show, in the order "Add" offers them */
export const HOME_ITEMS: Record<string, Schema> = {
    "centered-title": { name: "Centered title", schemaVersion: 1, options: [text("Heading text", "text")] },
    "anime-continue-watching": { name: "Continue Watching", schemaVersion: 1 },
    "anime-continue-watching-header": { name: "Continue Watching Header", schemaVersion: 1 },
    "anime-library": {
        name: "Anime Library",
        schemaVersion: 2,
        options: [statuses({
            CURRENT: "Currently watching",
            PAUSED: "Paused",
            PLANNING: "Planning",
            COMPLETED: "Completed",
            DROPPED: "Dropped",
        })],
    },
    "my-lists": {
        name: "My Lists",
        schemaVersion: 1,
        options: [
            statuses({
                CURRENT: "Current",
                REPEATING: "Repeating",
                PAUSED: "Paused",
                PLANNING: "Planning",
                COMPLETED: "Completed",
                DROPPED: "Dropped",
            }),
            select("Anime or manga", "type", choices({ anime: "Anime", manga: "Manga" })),
            text("Custom list", "customListName"),
        ],
    },
    "local-anime-library": { name: "Local Anime Library", schemaVersion: 2 },
    "library-upcoming-episodes": { name: "Upcoming Library Episodes", schemaVersion: 1 },
    "aired-recently": { name: "Aired Recently (Global)", schemaVersion: 1 },
    "missed-sequels": { name: "Missed Sequels", schemaVersion: 1 },
    "anime-schedule-calendar": {
        name: "Anime Schedule Calendar",
        schemaVersion: 2,
        options: [select("Shows", "type", choices({ "my-lists": "Anime on my lists", global: "All airing anime" }))],
    },
    "local-anime-library-stats": { name: "Local Anime Library Stats", schemaVersion: 1 },
    "discover-header": { name: "Discover Header", schemaVersion: 1 },
    "anime-carousel": {
        name: "Anime Carousel",
        schemaVersion: 3,
        // AniList knows no season for manga, so only this carousel offers it
        options: carouselFields(
            { TV: "TV", MOVIE: "Movie", OVA: "OVA", ONA: "ONA", SPECIAL: "Special" },
            [select("Season", "season", choices({ WINTER: "Winter", SPRING: "Spring", SUMMER: "Summer", FALL: "Fall" }))],
        ),
    },
    "manga-carousel": {
        name: "Manga Carousel",
        schemaVersion: 1,
        options: carouselFields({ MANGA: "Manga", ONE_SHOT: "One shot" }),
    },
    "manga-library": {
        name: "Manga Library",
        schemaVersion: 2,
        options: [statuses({
            CURRENT: "Currently reading",
            REPEATING: "Rereading",
            PLANNING: "Planning",
            PAUSED: "Paused",
            COMPLETED: "Completed",
            DROPPED: "Dropped",
        })],
    },
}

export const HOME_ITEM_IDS = Object.keys(HOME_ITEMS)
