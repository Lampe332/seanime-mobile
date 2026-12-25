import { DLNA_CAST_EVENT, DlnaCastEvent } from "@/api/hooks/dlna_cast.helpers"
import { useWebsocketMessageListener } from "@/main/_hooks/handle-websockets"

// DLNA casting runs in the Go server (backend/internal/dlnacast). Every call returns at once; the results arrive as
// "dlna-cast" events (useDlnaCastEvents). Google Cast is a separate library (react-native-google-cast).

export function useDlnaCastEvents(onEvent: (event: DlnaCastEvent) => void, deps: any[] = []) {
    useWebsocketMessageListener<DlnaCastEvent>({ type: DLNA_CAST_EVENT, onMessage: onEvent, deps })
}
