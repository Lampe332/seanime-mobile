import type { CoreEventType } from "@/core"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/language/app-language"
import { useWebsocketMessageListener } from "@/state/handle-websockets"
import { phoneToastText } from "@/shell/listeners/phone-toast-text"

/** Shows what the core wants to tell the user, and writes what plugins log */
export function useMiscEventListeners() {
    const t = useTr()
    const translated = (text: string) => phoneToastText(text, t)

    useText("info-toast", text => toast.info(translated(text)))
    useText("success-toast", text => toast.success(text))
    useText("warning-toast", text => toast.warning(text))
    useText("error-toast", text => toast.error(translated(text)))
    useWebsocketMessageListener<string>({ type: "console-log", onMessage: line => console.log(line) })
    useWebsocketMessageListener<string>({ type: "console-warn", onMessage: line => console.warn(line) })
}

function useText(type: CoreEventType, show: (text: string) => void) {
    useWebsocketMessageListener<string>({
        type,
        onMessage: text => {
            if (text) show(text)
        },
    })
}
