// Building blocks for the other files. Only Nullish is part of the public surface.
export type Nullish<T> = T | null | undefined

export type Texts<K extends string> = Record<K, string>
export type Numbers<K extends string> = Record<K, number>
export type Flags<K extends string> = Record<K, boolean>

export type Day = Partial<Numbers<"year" | "month" | "day">>
export type Sorted<T extends string> = T | `${T}_DESC`
export type Edges<T> = { edges?: T[] }

/** A database row, with the columns every table has. */
export type Row<T> = T & { id: number } & Partial<Texts<"createdAt" | "updatedAt">>
