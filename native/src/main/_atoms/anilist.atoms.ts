import { AnilistAnime, AnimeListState } from "@/api/types"
import { atom } from "jotai"

export const anilistUserAnimeMediaAtom = atom<AnilistAnime[] | undefined>(undefined)

// e.g. { "123": { ... } }
export const anilistUserAnimeListDataAtom = atom<Record<string, AnimeListState>>({})
