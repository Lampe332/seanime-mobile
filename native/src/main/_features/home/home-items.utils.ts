import { Models_HomeItem, Nullish } from "@/api/generated/types"
import { GENRES } from "@/main/search/_lib/anilist-names"
import { SEARCH_COUNTRIES } from "@/main/search/_lib/search-phone"

export const DEFAULT_HOME_ITEMS: Models_HomeItem[] = [
    {
        id: "anime-continue-watching",
        type: "anime-continue-watching",
        schemaVersion: 1,
    },
    {
        id: "anime-library",
        type: "anime-library",
        schemaVersion: 2,
        options: {
            statuses: ["CURRENT", "PAUSED", "PLANNING", "COMPLETED", "DROPPED"],
        },
    },
    // below the own lists: a short library does not end in an empty page
    {
        id: "home-trending",
        type: "anime-carousel",
        schemaVersion: 3,
        options: {
            sorting: "TRENDING_DESC",
        },
    },
]

export function isAnimeLibraryItemsOnly(items: Nullish<Models_HomeItem[]>) {
    if (!items) return true

    for (const item of items) {
        if (![
            "anime-continue-watching",
            "anime-library",
            "anime-continue-watching-header",
            "local-anime-library",
            "local-anime-library-stats",
            "library-upcoming-episodes",
        ].includes(item.type)) {
            return false
        }
    }
    return true
}

type HomeItemSchema = {
    name: string
    kind: ("row" | "header")[]
    options?: { label: string, name: string, type: string, options?: any[] }[]
    schemaVersion: number
    description?: string
}

const _carouselOptions = [
    {
        label: "Section title",
        type: "text",
        name: "name",
    },
    {
        label: "Sort by",
        type: "select",
        name: "sorting",
        options: [
            {
                label: "Most popular",
                value: "POPULARITY_DESC",
            },
            {
                label: "Trending",
                value: "TRENDING_DESC",
            },
            {
                label: "Romaji title, A to Z",
                value: "TITLE_ROMAJI_ASC",
            },
            {
                label: "Romaji title, Z to A",
                value: "TITLE_ROMAJI_DESC",
            },
            {
                label: "English title, A to Z",
                value: "TITLE_ENGLISH_ASC",
            },
            {
                label: "English title, Z to A",
                value: "TITLE_ENGLISH_DESC",
            },
            {
                label: "Score, lowest first",
                value: "SCORE",
            },
            {
                label: "Score, highest first",
                value: "SCORE_DESC",
            },
        ],
    },
    {
        label: "Status",
        type: "multi-select",
        name: "status",
        options: [
            {
                label: "Releasing",
                value: "RELEASING",
            },
            {
                label: "Finished",
                value: "FINISHED",
            },
            {
                label: "Not yet released",
                value: "NOT_YET_RELEASED",
            },
        ],
    },
    {
        label: "Format",
        type: "select",
        name: "format",
        options: [
            {
                label: "TV",
                value: "TV",
            },
            {
                label: "Movie",
                value: "MOVIE",
            },
            {
                label: "OVA",
                value: "OVA",
            },
            {
                label: "ONA",
                value: "ONA",
            },
            {
                label: "Special",
                value: "SPECIAL",
            },
        ],
    },
    {
        label: "Genres",
        type: "multi-select",
        options: GENRES.map(n => ({ value: n, label: n })),
        name: "genres",
    },
    {
        label: "Season",
        type: "select",
        name: "season",
        options: [
            { value: "WINTER", label: "Winter" },
            { value: "SPRING", label: "Spring" },
            { value: "SUMMER", label: "Summer" },
            { value: "FALL", label: "Fall" },
        ],
    },
    {
        label: "Year",
        type: "number",
        name: "year",
        min: 0,
        max: 2100,
    },
    {
        label: "Country of origin",
        type: "select",
        name: "countryOfOrigin",
        options: SEARCH_COUNTRIES.map(country => ({ value: country.value, label: country.en })),
    },
]

export const HOME_ITEMS = {
    "centered-title": {
        name: "Centered title",
        kind: ["row"],
        schemaVersion: 1,
        description: "Display a centered title text.",
        options: [{
            label: "Heading text",
            type: "text",
            name: "text",
        }],
    },
    "anime-continue-watching": {
        name: "Continue Watching",
        kind: ["row", "header"],
        schemaVersion: 1,
        description: "Display a list of episodes you are currently watching.",
    },
    "anime-continue-watching-header": {
        name: "Continue Watching Header",
        kind: ["header"],
        schemaVersion: 1,
        description: "Display a header with a carousel of anime you are currently watching.",
    },
    "anime-library": {
        name: "Anime Library",
        kind: ["row"],
        schemaVersion: 2,
        description: "Display anime you have downloaded / you are currently watching by status.",
        options: [
            {
                label: "Statuses",
                name: "statuses",
                type: "multi-select",
                options: [
                    {
                        value: "CURRENT",
                        label: "Currently watching",
                    },
                    {
                        value: "PAUSED",
                        label: "Paused",
                    },
                    {
                        value: "PLANNING",
                        label: "Planning",
                    },
                    {
                        value: "COMPLETED",
                        label: "Completed",
                    },
                    {
                        value: "DROPPED",
                        label: "Dropped",
                    },
                ],
            },
        ],
    },
    "my-lists": {
        name: "My Lists",
        kind: ["row"],
        schemaVersion: 1,
        description: "Display media from your lists by status.",
        options: [
            {
                label: "Statuses",
                name: "statuses",
                type: "multi-select",
                options: [
                    {
                        value: "CURRENT",
                        label: "Current",
                    },
                    {
                        value: "REPEATING",
                        label: "Repeating",
                    },
                    {
                        value: "PAUSED",
                        label: "Paused",
                    },
                    {
                        value: "PLANNING",
                        label: "Planning",
                    },
                    {
                        value: "COMPLETED",
                        label: "Completed",
                    },
                    {
                        value: "DROPPED",
                        label: "Dropped",
                    },
                ],
            },
            {
                label: "Anime or manga",
                name: "type",
                type: "select",
                options: [
                    {
                        label: "Anime",
                        value: "anime",
                    },
                    {
                        label: "Manga",
                        value: "manga",
                    },
                ],
            },
            {
                label: "Custom list",
                type: "text",
                name: "customListName",
            },
        ],
    },
    "local-anime-library": {
        name: "Local Anime Library",
        kind: ["row"],
        schemaVersion: 2,
        description: "Display the anime you have in your local library, one row per list.",
    },
    "library-upcoming-episodes": {
        name: "Upcoming Library Episodes",
        kind: ["row"],
        schemaVersion: 1,
        description: "Display a carousel of upcoming episodes from anime you have in your library.",
    },
    "aired-recently": {
        name: "Aired Recently (Global)",
        kind: ["row"],
        schemaVersion: 1,
        description: "Display a carousel of anime episodes that aired recently.",
    },
    "missed-sequels": {
        name: "Missed Sequels",
        kind: ["row"],
        schemaVersion: 1,
        description: "Display a carousel of sequels that aren't in your collection.",
    },
    "anime-schedule-calendar": {
        name: "Anime Schedule Calendar",
        kind: ["row"],
        schemaVersion: 2,
        description: "Display a calendar of anime episodes based on their airing schedule.",
        options: [
            {
                label: "Shows",
                name: "type",
                type: "select",
                options: [
                    {
                        label: "Anime on my lists",
                        value: "my-lists",
                    },
                    {
                        label: "All airing anime",
                        value: "global",
                    },
                ],
            },
        ],
    },
    "local-anime-library-stats": {
        name: "Local Anime Library Stats",
        kind: ["row"],
        schemaVersion: 1,
        description: "Display the stats for your local anime library.",
    },
    "discover-header": {
        name: "Discover Header",
        kind: ["header"],
        schemaVersion: 1,
        description: "Display a header with a carousel of anime that are trending.",
    },
    "anime-carousel": {
        name: "Anime Carousel",
        kind: ["row"],
        schemaVersion: 3,
        options: _carouselOptions,
        description: "Display a carousel of anime based on the selected options.",
    },
    "manga-carousel": {
        name: "Manga Carousel",
        kind: ["row"],
        schemaVersion: 1,
        description: "Display a carousel of manga based on the selected options.",
        // AniList has no season for manga (LIST_MANGA has none): the option would do nothing
        options: _carouselOptions.filter(n => n.name !== "season").map(n => {
            if (n.name === "format") {
                return {
                    ...n,
                    options: [
                        {
                            label: "Manga",
                            value: "MANGA",
                        },
                        {
                            label: "One shot",
                            value: "ONE_SHOT",
                        },
                    ],
                }
            }
            return n
        }),
    },
    "manga-library": {
        name: "Manga Library",
        kind: ["row", "header"],
        schemaVersion: 2,
        description: "Display a list of manga you have in your library by status.",
        options: [
            {
                label: "Statuses",
                name: "statuses",
                type: "multi-select",
                options: [
                    {
                        value: "CURRENT",
                        label: "Currently reading",
                    },
                    {
                        value: "REPEATING",
                        label: "Rereading",
                    },
                    {
                        value: "PLANNING",
                        label: "Planning",
                    },
                    {
                        value: "PAUSED",
                        label: "Paused",
                    },
                    {
                        value: "COMPLETED",
                        label: "Completed",
                    },
                    {
                        value: "DROPPED",
                        label: "Dropped",
                    },
                ],
            },
        ],
    },
} as Record<string, HomeItemSchema>

export const HOME_ITEM_IDS = Object.keys(HOME_ITEMS) as (keyof typeof HOME_ITEMS)[]

