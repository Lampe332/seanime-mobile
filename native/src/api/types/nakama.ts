import type { Flags, Numbers, Texts } from "./base"

type Connection = { connectionMode: "direct" | "rooms" }

export type NakamaAnswer = { success: boolean; message: string }
export type HostConnection = Connection
    & Flags<"connected" | "authenticated">
    & Texts<"url" | "peerId" | "username">
    & { lastPing?: string }

export type WatchPartyMember = Texts<"id" | "username">
    & Numbers<"latency" | "bufferHealth">
    & Flags<"isHost" | "canControl" | "isReady" | "isBuffering" | "isRelayOrigin" | "useDenshiPlayer">

export type WatchParty = { id: string } & Flags<"isRelayMode" | "isRoom"> & {
    participants?: Record<string, WatchPartyMember>
    settings?: Numbers<"syncThreshold" | "maxBufferWaitTime">
    createdAt?: string
}

export type NakamaStatus = Connection & Flags<"isHost" | "isConnectedToHost"> & {
    connectedPeers?: string[]
    hostConnectionStatus?: HostConnection
    currentWatchPartySession?: WatchParty
    currentRoom?: { roomId: string; createdAt?: string; expiresAt?: string }
}
