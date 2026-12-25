import { getClientIdentity, subscribeToClientIdentity } from "@/lib/server/client-id"
import { WebSocketContext, websocketAtom } from "@/main/_atoms/websocket.atoms"
import { atom, useAtomValue, useSetAtom } from "jotai"
import React from "react"

/** Never true: the app runs without a server */
export const websocketConnectedAtom = atom(false)

export const clientIdAtom = atom<string | null>(null)

export function WebsocketProvider({ children }: { children: React.ReactNode }) {
    const socket = useAtomValue(websocketAtom)
    const setClientId = useSetAtom(clientIdAtom)

    React.useEffect(() => {
        const take = ({ clientId }: { clientId: string }) => setClientId(clientId || null)
        take(getClientIdentity())
        return subscribeToClientIdentity(take)
    }, [setClientId])

    return <WebSocketContext.Provider value={socket}>{children}</WebSocketContext.Provider>
}
