import type { Flags, Numbers, Texts } from "./base"

type Connection = { connectionMode: "direct" | "rooms" }

export type Nakama_MessageResponse = { success: boolean; message: string }
export type Nakama_HostConnectionStatus = Connection
    & Flags<"connected" | "authenticated">
    & Texts<"url" | "peerId" | "username">
    & { lastPing?: string }

export type Nakama_WatchPartySessionParticipant = Texts<"id" | "username">
    & Numbers<"latency" | "bufferHealth">
    & Flags<"isHost" | "canControl" | "isReady" | "isBuffering" | "isRelayOrigin" | "useDenshiPlayer">

export type Nakama_WatchPartySession = { id: string } & Flags<"isRelayMode" | "isRoom"> & {
    participants?: Record<string, Nakama_WatchPartySessionParticipant>
    settings?: Numbers<"syncThreshold" | "maxBufferWaitTime">
    createdAt?: string
}

export type Nakama_NakamaStatus = Connection & Flags<"isHost" | "isConnectedToHost"> & {
    connectedPeers?: string[]
    hostConnectionStatus?: Nakama_HostConnectionStatus
    currentWatchPartySession?: Nakama_WatchPartySession
    currentRoom?: { roomId: string; createdAt?: string; expiresAt?: string }
}
