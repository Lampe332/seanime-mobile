// geschrieben nach: öffentliche AniList-Doku (MediaSeason: WINTER "Months December to February", SPRING, SUMMER, FALL); kein Server-Quelltext

const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"] as const
export type SeasonName = typeof SEASONS[number]
export type SeasonYear = { season: SeasonName, year: number }

/** AniList's season of a month (1 to 12): winter is December to February, and December counts to the next year's winter */
export function seasonOfDate(year: number, month: number): SeasonYear {
    return { season: SEASONS[Math.floor((month % 12) / 3)], year: month === 12 ? year + 1 : year }
}

export function previousSeason({ season, year }: SeasonYear): SeasonYear {
    return season === "WINTER" ? { season: "FALL", year: year - 1 } : { season: SEASONS[SEASONS.indexOf(season) - 1], year }
}

export function nextSeason({ season, year }: SeasonYear): SeasonYear {
    return season === "FALL" ? { season: "WINTER", year: year + 1 } : { season: SEASONS[SEASONS.indexOf(season) + 1], year }
}
