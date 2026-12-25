import type { SeaWebsocketEvent } from "@/lib/server/queries.types"
import { listenForPluginEvent, listenForServerEvent } from "@/lib/server/server-events"
import type { WSEvents } from "@/lib/server/ws-events"
import { WebSocketContext } from "@/main/_atoms/websocket.atoms"
import { useContext, useEffect } from "react"

/*
 * The app hears its core here (lib/server/server-events.ts). There is no server to talk back to: what is sent goes
 * nowhere, and sending leaves no queue, timer or log line behind.
 */

export function useWebsocketMessageListener<TData = unknown>({ type, onMessage, deps = [] }: {
    type: WSEvents | string
    onMessage: (data: TData) => void
    deps?: any[]
}): null {
    const socket = useContext(WebSocketContext)
    useEffect(() => listenForServerEvent<TData>(socket, type, onMessage), [socket, type, onMessage, ...deps])
    return null
}

/** An empty `extensionId` hears all plugins */
export function useWebsocketPluginMessageListener<TData = unknown>({ type, extensionId, onMessage }: {
    type: string
    extensionId: string
    onMessage: (data: TData, extensionId: string) => void
}): null {
    const socket = useContext(WebSocketContext)
    useEffect(() => listenForPluginEvent<TData>(socket, type, extensionId, onMessage), [socket, type, extensionId, onMessage])
    return null
}

// Made once: callers list these in effect dependencies, and a new function per render would restart their timers.
const sender = {
    /** false: the message was not sent */
    sendMessage: <TData>(_data: SeaWebsocketEvent<TData>): boolean => false,
    sendPluginMessage: (_type: string, _payload: any, _extensionId?: string): boolean => true,
}

export function useWebsocketSender() {
    return sender
}
