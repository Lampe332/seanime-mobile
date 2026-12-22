// geschrieben nach: changes.ts und store.ts daneben (Form der gemerkten Listen und Titel-Seiten); kein Server-Quelltext
type Entries = { entries?: readonly ({ mediaId?: number, media?: { id: number } | null } | null)[] | null } | null
/** A list answer as the app keeps it: AniList's collection, or the library's and the manga lists' own form */
export type ListAnswer = { MediaListCollection?: { lists?: readonly Entries[] | null } | null, lists?: readonly Entries[] | null }
/** A title's page as the app keeps it */
export type PageAnswer = { listData?: unknown }

/**
 * Whether a change puts a title on Planning that is on no list yet, by what the app has loaded: then the toast says where it
 * went. A title already on a list, or with nothing loaded to tell, is a plain update.
 */
export function addsToPlanning(status: string | undefined, id: number, page: PageAnswer | undefined, answers: readonly (ListAnswer | undefined)[]): boolean {
    if (status !== "PLANNING" || page?.listData) return false
    const loaded = answers.filter(answer => !!answer)
    const listed = loaded.some(answer => (answer.MediaListCollection?.lists ?? answer.lists ?? [])
        .some(list => list?.entries?.some(entry => (entry?.media?.id ?? entry?.mediaId) === id && !isUnlisted(entry))))
    return !listed && (!!page || loaded.length > 0)
}

/** The library also holds local files of titles on no list; those come without list data */
function isUnlisted(entry: object | null | undefined) {
    return !!entry && "libraryData" in entry && !("listData" in entry && entry.listData)
}
