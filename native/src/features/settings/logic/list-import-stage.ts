/* The steps of the list import sheet (list-import-group.tsx) and what a change of the Anime/Manga tab does to them */

export type ImportStage = "choose" | "reading" | "list-not-read" | "preview" | "importing" | "done"

/**
 * A tab change: null while a file is being read (the tab stays). Waiting for the list ("list-not-read") the read file
 * belongs to the other tab's kind, so it is let go and the sheet starts again; a retry never plans it as the other kind.
 */
export function afterTabChange(stage: ImportStage): { stage: ImportStage, dropFile: boolean } | null {
    if (stage === "choose") return { stage, dropFile: false }
    if (stage === "list-not-read") return { stage: "choose", dropFile: true }
    return null
}
