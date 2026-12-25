// geschrieben nach: eigene Prüfungen, die vorher in fast jeder Datei des Kerns standen; kein Server-Quelltext

/* Reading values whose form is not certain: a request's body, an answer from the network, a stored text. */

export type Json = Record<string, unknown>

export const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)

/** The object itself (a request's body, a part of an answer); everything else counts as an empty one */
export const recordOf = (value: unknown): Json => (isRecord(value) ? value : {})

export const text = (value: unknown): string => (typeof value === "string" ? value : "")

/** A whole number above 0; everything else is 0 */
export const whole = (value: unknown): number => (typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0)

/** Without the fields that are undefined: they would be missing in the stored JSON anyway */
export const withoutUndefined = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T
