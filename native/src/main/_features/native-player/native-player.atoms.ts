import { PlaybackInfo } from "@/api/types"
import { atomWithImmer } from "jotai-immer"

export type NativePlayerState = {
    active: boolean
    playbackInfo: PlaybackInfo | null
    playbackError: string | null
    loadingState: string | null
}

export const emptyPlayerSession: NativePlayerState = {
    active: false,
    playbackInfo: null,
    playbackError: null,
    loadingState: null,
}

export const playerSessionAtom = atomWithImmer<NativePlayerState>(emptyPlayerSession)
