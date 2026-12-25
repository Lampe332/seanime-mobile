import type { AL_MediaListStatus, Anime_LibraryCollection, Anime_LibraryCollectionEntry, Anime_LibraryCollectionList } from "@/api/generated/types"

const LIST_ORDER: AL_MediaListStatus[] = ["CURRENT", "PAUSED", "PLANNING", "COMPLETED", "DROPPED"]

type Entries = Anime_LibraryCollectionEntry[]

/** The lists in the app's order, each with the entries `pick` leaves; emptied lists stay */
export function arrangeLibraryLists(lists: Anime_LibraryCollectionList[] | undefined, pick: (entries: Entries | undefined) => Entries): Anime_LibraryCollectionList[] {
    return LIST_ORDER.flatMap(type => {
        const list = lists?.find(candidate => candidate.type === type)
        return list ? [{ type, status: list.status, entries: pick(list.entries) }] : []
    })
}

/** Puts the anime that are only streamed into "Currently watching", which then comes first */
export function withStreamedAnime(collection: Anime_LibraryCollection | undefined): Anime_LibraryCollection | undefined {
    const stream = collection?.stream
    if (!stream) return collection
    const lists = collection.lists ?? []
    const watching = lists.find(list => list.type === "CURRENT")?.entries ?? []
    const known = new Set(watching.map(entry => entry.mediaId))
    const streamed = (stream.anime ?? []).filter(anime => !known.has(anime.id)).map(anime => ({
        media: anime,
        mediaId: anime.id,
        listData: stream.listData?.[anime.id],
        libraryData: undefined,
    }))
    return {
        ...collection,
        lists: [
            { type: "CURRENT", status: "CURRENT", entries: [...watching, ...streamed] },
            ...lists.filter(list => list.type !== "CURRENT"),
        ],
    }
}
