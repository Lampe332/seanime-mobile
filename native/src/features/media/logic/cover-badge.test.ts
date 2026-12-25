import { describe, expect, it } from "vitest"
import { chainSeason, coverBadge, groupBadge, laterPart, type BadgeMedia } from "./cover-badges"

/** An AniList anime as the cover chain query answers it: format, titles and its PREQUEL edges */
function anime(id: number, format: string | null, romaji: string, prequels: { id: number, format: string }[] = [], english?: string): BadgeMedia {
    return {
        id,
        format,
        title: { romaji, english: english ?? null },
        relations: {
            edges: [
                { relationType: "ADAPTATION", node: { id: id + 900000, type: "MANGA", format: "MANGA" } },
                ...prequels.map(prequel => ({ relationType: "PREQUEL", node: { id: prequel.id, type: "ANIME", format: prequel.format } })),
            ],
        },
    }
}

function library(...items: BadgeMedia[]) {
    const byId = new Map(items.map(item => [item.id, item]))
    return (id: number) => byId.get(id)
}

const jojo = [
    anime(1, "OVA", "JoJo no Kimyou na Bouken (1993)"),
    anime(14719, "TV", "JoJo no Kimyou na Bouken (TV)", [{ id: 1, format: "OVA" }]),
    anime(20474, "TV", "JoJo no Kimyou na Bouken: Stardust Crusaders", [{ id: 14719, format: "TV" }]),
    anime(20799, "TV", "JoJo no Kimyou na Bouken: Stardust Crusaders - Egypt-hen", [{ id: 20474, format: "TV" }]),
    anime(21450, "TV", "JoJo no Kimyou na Bouken: Diamond wa Kudakenai", [{ id: 20799, format: "TV" }]),
    anime(102883, "TV", "JoJo no Kimyou na Bouken: Ougon no Kaze", [{ id: 21450, format: "TV" }]),
    anime(131942, "ONA", "JoJo no Kimyou na Bouken: Stone Ocean", [{ id: 102883, format: "TV" }]),
    anime(146722, "ONA", "JoJo no Kimyou na Bouken: Stone Ocean Part 2", [{ id: 131942, format: "ONA" }]),
    anime(159831, "ONA", "JoJo no Kimyou na Bouken: Stone Ocean Part 3", [{ id: 146722, format: "ONA" }]),
]
const steelBallRun = anime(176301, "ONA", "JoJo no Kimyou na Bouken: Steel Ball Run", [{ id: 159831, format: "ONA" }],
    "JoJo's Bizarre Adventure Part 7: Steel Ball Run")

const buta = [
    anime(101291, "TV", "Seishun Buta Yarou wa Bunny Girl Senpai no Yume wo Minai"),
    anime(104157, "MOVIE", "Seishun Buta Yarou wa Yumemiru Shoujo no Yume wo Minai", [{ id: 101291, format: "TV" }]),
    anime(161474, "MOVIE", "Seishun Buta Yarou wa Odekake Sister no Yume wo Minai", [{ id: 104157, format: "MOVIE" }]),
    anime(161475, "MOVIE", "Seishun Buta Yarou wa Randoseru Girl no Yume wo Minai", [{ id: 161474, format: "MOVIE" }]),
    anime(171627, "TV", "Seishun Buta Yarou wa Santa Claus no Yume wo Minai", [{ id: 161475, format: "MOVIE" }]),
]
const dearFriend = anime(186010, "TV", "Seishun Buta Yarou wa Dear Friend no Yume wo Minai", [{ id: 171627, format: "TV" }])

const ace = [
    anime(20786, "TV", "Diamond no Ace"),
    anime(21115, "TV", "Diamond no Ace: Second Season", [{ id: 20786, format: "TV" }]),
    anime(105310, "TV", "Diamond no Ace: act II", [{ id: 21115, format: "TV" }]),
    anime(178421, "TV", "Diamond no Ace act II: Second Season", [{ id: 105310, format: "TV" }]),
]
const acePart2 = anime(189902, "TV", "Diamond no Ace act II: Second Season Part 2", [{ id: 178421, format: "TV" }])

const blackClover = anime(97940, "TV", "Black Clover")
const blackCloverMovie = anime(140200, "MOVIE", "Black Clover: Mahou Tei no Ken", [{ id: 97940, format: "TV" }])
const blackClover2 = anime(186300, "TV", "Black Clover 2nd Season", [{ id: 140200, format: "MOVIE" }, { id: 97940, format: "TV" }])

const kusuriya = [
    anime(161645, "TV", "Kusuriya no Hitorigoto"),
    anime(176302, "TV", "Kusuriya no Hitorigoto 2nd Season", [{ id: 161645, format: "TV" }]),
]
const kusuriya3 = anime(186900, "TV", "Kusuriya no Hitorigoto 3rd Season", [{ id: 176302, format: "TV" }])

describe("coverBadge", () => {
    it("Steel Ball Run is season 7: an OVA does not count, Stone Ocean's parts are one season", () => {
        expect(coverBadge(steelBallRun, library(...jojo))).toBe("S7")
    })
    it("ONE PIECE is season 1: an ONA of one episode before it is no season, one of several is", () => {
        const pilot = anime(167404, "ONA", "ONE PIECE: Pilot")
        const onePiece = anime(21, "TV", "ONE PIECE", [{ id: 167404, format: "ONA" }])
        expect(coverBadge(onePiece, library({ ...pilot, episodes: 1 }))).toBe("S1")
        expect(coverBadge(onePiece, library({ ...pilot, episodes: 12 }))).toBe("S2")
        expect(coverBadge(onePiece, library({ ...pilot, episodes: null }))).toBe("S2")
        // the card's own title keeps its number
        expect(coverBadge({ ...steelBallRun, episodes: 1 }, library(...jojo.map(item => item.format === "ONA" ? { ...item, episodes: 12 } : item)))).toBe("S7")
    })
    it("Dear Friend is season 3: the films between the series do not count", () => {
        expect(coverBadge(dearFriend, library(...buta))).toBe("S3")
    })
    it("Diamond no Ace act II: Second Season Part 2 is season 4: Part 2 shares the season of Part 1", () => {
        expect(coverBadge(acePart2, library(...ace))).toBe("S4")
    })
    it("Koori no Jouheki, a series with only its manga, is season 1", () => {
        expect(coverBadge(anime(185213, "TV", "Koori no Jouheki"), library())).toBe("S1")
    })
    it("Black Clover 2nd Season is season 2 and follows the series, not the film", () => {
        expect(coverBadge(blackClover2, library(blackClover, blackCloverMovie))).toBe("S2")
        expect(coverBadge(kusuriya3, library(...kusuriya))).toBe("S3")
    })
    it("a film, a special, an OVA and a music video name their format", () => {
        expect(coverBadge(blackCloverMovie, library())).toBe("MOV")
        expect(coverBadge(anime(5, "SPECIAL", "Some Show Specials"), library())).toBe("SPC")
        expect(coverBadge(anime(6, "OVA", "Some Show OVA"), library())).toBe("OVA")
        expect(coverBadge(anime(7, "MUSIC", "Some Song"), library())).toBe("MV")
    })
    it("a series with no prequel is season 1, a TV short too", () => {
        expect(coverBadge(anime(8, "TV", "One Piece"), library())).toBe("S1")
        expect(coverBadge(anime(9, "TV_SHORT", "Short Show"), library())).toBe("S1")
    })
    it("without a format the tab still says something", () => {
        expect(coverBadge({ id: 10, format: null, title: { romaji: "Unknown" } }, library())).toBe("TV")
        expect(coverBadge({ id: 11 }, library())).toBe("TV")
    })
    it("before the chain is known the title decides, else TV: never a guessed number", () => {
        const bare = (format: string, romaji: string): BadgeMedia => ({ id: 12, format, title: { romaji } })
        expect(coverBadge(bare("TV", "Black Clover 2nd Season"), library())).toBe("S2")
        expect(coverBadge(bare("TV", "Mushoku Tensei III"), library())).toBe("S3")
        expect(coverBadge(bare("ONA", "Koori no Jouheki"), library())).toBe("TV")
        expect(coverBadge(bare("TV", "Diamond no Ace: act II"), library())).toBe("S2")
        expect(coverBadge(bare("TV", "Overlord Third Season"), library())).toBe("S3")
    })
})

describe("a chain that is still being asked for", () => {
    const zero = anime(10087, "TV", "Fate/Zero")
    const zero2 = anime(11741, "TV", "Fate/Zero 2nd Season", [{ id: 10087, format: "TV" }])
    const ubw = anime(19603, "TV", "Fate/stay night: Unlimited Blade Works", [{ id: 11741, format: "TV" }])
    it("shows no season it takes back later (S2, then S3)", () => {
        expect(coverBadge({ ...ubw, relations: null }, library())).toBe("TV")
        expect(coverBadge(ubw, library())).toBe("TV")
        expect(coverBadge(ubw, library(zero2))).toBe("TV")
        expect(coverBadge(ubw, library(zero2, zero))).toBe("S3")
    })
    it("leaves a group without a span until all its series are known", () => {
        expect(groupBadge([zero, ubw], library(zero2))).toBe("TV")
        expect(groupBadge([zero, ubw], library(zero2, zero))).toBe("S1+3")
    })
})

describe("chainSeason", () => {
    it("names the link whose data is missing", () => {
        expect(chainSeason({ id: 12, format: "TV" }, library())).toEqual({ season: 1, complete: false, missing: 12 })
        expect(chainSeason(dearFriend, library())).toEqual({ season: 1, complete: false, missing: 171627 })
        expect(chainSeason(steelBallRun, library(...jojo.slice(5)))).toEqual({ season: 3, complete: false, missing: 21450 })
    })
    it("stops on a loop", () => {
        const a = anime(20, "TV", "A", [{ id: 21, format: "TV" }])
        const b = anime(21, "TV", "B", [{ id: 20, format: "TV" }])
        expect(chainSeason(a, library(a, b))).toEqual({ season: 2, complete: true, missing: null })
    })
})

describe("laterPart", () => {
    it("knows a later part or cour, not a numbered arc", () => {
        expect(laterPart({ romaji: "Shingeki no Kyojin: The Final Season Part 2" })).toBe(true)
        expect(laterPart({ romaji: "Some Show 2nd Cour" })).toBe(true)
        expect(laterPart({ romaji: "Some Show Part 1" })).toBe(false)
        expect(laterPart({ english: "JoJo's Bizarre Adventure Part 7: Steel Ball Run" })).toBe(false)
    })
})

describe("groupBadge", () => {
    it("spans the seasons of the group's series parts, films and specials between them not counted", () => {
        expect(groupBadge(buta, library(...buta))).toBe("S1-2")
        expect(groupBadge([...kusuriya, kusuriya3], library(...kusuriya, kusuriya3))).toBe("S1-3")
        // a season that stands in another list is not claimed: season 2 is still being watched
        expect(groupBadge([kusuriya[0]!, kusuriya3], library(...kusuriya, kusuriya3))).toBe("S1+3")
        expect(groupBadge([blackClover, blackCloverMovie, blackClover2], library(blackClover, blackCloverMovie, blackClover2))).toBe("S1-2")
    })

    it("names one season alone when the group holds only that one", () => {
        const kusuriya2 = kusuriya[1]!
        const film = anime(186999, "MOVIE", "Kusuriya no Hitorigoto Movie", [{ id: kusuriya2.id, format: "TV" }])
        expect(groupBadge([kusuriya2, film], library(...kusuriya, film))).toBe("S2")
        expect(groupBadge([buta[0]!, buta[1]!], library(...buta))).toBe("S1")
    })

    it("takes the first part's tab when the group holds only films or specials", () => {
        expect(groupBadge([buta[1]!, buta[2]!, buta[3]!], library(...buta))).toBe("MOV")
        const special = anime(500, "SPECIAL", "Some Special")
        expect(groupBadge([special, buta[1]!], library(...buta, special))).toBe("SPC")
    })
})
