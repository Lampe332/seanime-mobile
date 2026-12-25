import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { WSEvents } from "@/lib/server/ws-events"
import { useWebsocketMessageListener } from "@/main/_hooks/handle-websockets"
import { phoneToastText } from "@/main/_listeners/phone-toast-text"

/** Shows what the core wants to tell the user, and writes what plugins log */
export function useMiscEventListeners() {
    const t = useTr()
    const translated = (text: string) => phoneToastText(text, t)

    useText(WSEvents.INFO_TOAST, text => toast.info(translated(text)))
    useText(WSEvents.SUCCESS_TOAST, text => toast.success(text))
    useText(WSEvents.WARNING_TOAST, text => toast.warning(text))
    useText(WSEvents.ERROR_TOAST, text => toast.error(translated(text)))
    useWebsocketMessageListener<string>({ type: WSEvents.CONSOLE_LOG, onMessage: line => console.log(line) })
    useWebsocketMessageListener<string>({ type: WSEvents.CONSOLE_WARN, onMessage: line => console.warn(line) })
}

function useText(type: WSEvents, show: (text: string) => void) {
    useWebsocketMessageListener<string>({
        type,
        onMessage: text => {
            if (text) show(text)
        },
    })
}
