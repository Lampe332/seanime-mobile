import { Button } from "@/components/ui/button/button"
import { Dialog } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { WSEvents } from "@/lib/server/ws-events"
import { useThemeColors } from "@/lib/theme/appearance"
import { type ExtensionPrompt, promptsAfter, withoutPrompt } from "@/main/_features/plugin/plugin-manager-logic"
import { useWebsocketMessageListener, useWebsocketSender } from "@/main/_hooks/handle-websockets"
import { websocketConnectedAtom } from "@/main/websocket-provider"
import { Image } from "expo-image"
import { useAtomValue } from "jotai"
import Download from "lucide-react-native/icons/download"
import KeyRound from "lucide-react-native/icons/key-round"
import Package from "lucide-react-native/icons/package"
import Settings from "lucide-react-native/icons/settings"
import ShieldCheck from "lucide-react-native/icons/shield-check"
import SquareTerminal from "lucide-react-native/icons/square-terminal"
import React from "react"
import { ScrollView, View } from "react-native"

const KIND_ICONS: Record<string, typeof ShieldCheck | undefined> = {
    auth: KeyRound,
    settings: Settings,
    extensions: Package,
    system: SquareTerminal,
    download: Download,
}

/** What extensions ask the user to allow, one at a time */
export function ExtensionPrompts() {
    const [queue, setQueue] = React.useState<ExtensionPrompt[]>([])
    const { sendMessage } = useWebsocketSender()
    const connected = useAtomValue(websocketConnectedAtom)

    const onPrompt = React.useCallback((prompt: ExtensionPrompt | null) => setQueue(current => promptsAfter(current, prompt)), [])
    useWebsocketMessageListener<ExtensionPrompt | null>({ type: WSEvents.EXTENSION_PROMPT, onMessage: onPrompt })

    React.useEffect(() => {
        if (connected) sendMessage({ type: WSEvents.EXTENSION_PROMPT_SYNC, payload: {} })
        // the sender is a new one on every render, only the connection counts
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [connected])

    const prompt = queue[0]
    if (!prompt) return null
    return (
        <PromptDialog
            prompt={prompt}
            onAnswer={allowed => {
                sendMessage({ type: WSEvents.EXTENSION_PROMPT_RESPONSE, payload: { id: prompt.id, allowed } })
                setQueue(current => withoutPrompt(current, prompt.id))
            }}
        />
    )
}

function PromptDialog({ prompt, onAnswer }: { prompt: ExtensionPrompt, onAnswer: (allowed: boolean) => void }) {
    const t = useTr()
    const colors = useThemeColors()
    const { extension, message, action, resource, details } = prompt
    const name = extension?.name
    const asker = name || t("An extension", "Eine Erweiterung")
    const KindIcon = KIND_ICONS[prompt.kind] ?? ShieldCheck

    return (
        <Dialog
            open
            // every way out but "Allow" is a no
            onOpenChange={open => {
                if (!open) onAnswer(false)
            }}
            title={message || t(
                `Allow this for the extension "${name || "Extension"}"?`,
                `Der Erweiterung „${name || "Erweiterung"}“ das erlauben?`,
            )}
            footer={(
                <View className="flex-1 gap-3">
                    <Button intent="secondary" size="lg" onPress={() => onAnswer(false)}>
                        {prompt.denyLabel || t("Don't allow", "Nicht erlauben")}
                    </Button>
                    <Button size="lg" onPress={() => onAnswer(true)}>
                        {prompt.allowLabel || t("Allow", "Erlauben")}
                    </Button>
                </View>
            )}
        >
            <View className="gap-3">
                <View className="h-16 w-16 items-center justify-center rounded-xl bg-sm-surface-control">
                    <KindIcon size={32} color={colors.smText} />
                    {!!extension?.icon && (
                        <Image
                            source={{ uri: extension.icon }}
                            style={{ position: "absolute", right: -8, bottom: -8, width: 28, height: 28, borderRadius: 10 }}
                        />
                    )}
                </View>
                <Muted>
                    {resource
                        ? t(`${asker} wants to do the following on "${resource}".`, `${asker} möchte Folgendes mit „${resource}“ machen.`)
                        : t(`${asker} wants to do the following.`, `${asker} möchte Folgendes machen.`)}
                </Muted>
                {!message && !!action && <Text selectable className="text-sm">{action}</Text>}
                {!!details?.length && (
                    <ScrollView style={{ maxHeight: 128 }} className="rounded-xl bg-sm-surface-raised p-3">
                        {/* takes the touch itself, else the dialog holds on to the drag and the list does not scroll */}
                        <View onStartShouldSetResponder={() => true}>
                            {details.map((detail, i) => <Text key={i} selectable className="text-sm">{detail}</Text>)}
                        </View>
                    </ScrollView>
                )}
            </View>
        </Dialog>
    )
}
