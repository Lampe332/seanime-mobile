import { API_ENDPOINTS } from "@/api/endpoints"
import { useExtensionList } from "@/api/hooks/extensions.hooks"
import { Sheet } from "@/components/ui/sheet/sheet"
import { useDebounce } from "@/hooks/use-debounce"
import { useTr } from "@/lib/app-language"
import { copyToClipboard } from "@/lib/helpers/browser"
import { usePathname, useRouter } from "@/lib/navigation"
import { WSEvents } from "@/lib/server/ws-events"
import { useWebsocketMessageListener } from "@/state/handle-websockets"
import { marketplaceUrlAtom } from "@/features/extensions/logic/marketplace.atoms"
import { useQueryClient } from "@tanstack/react-query"
import { useGlobalSearchParams } from "expo-router"
import { atom, getDefaultStore, useSetAtom } from "jotai"
import React from "react"
import { useWindowDimensions, View } from "react-native"
import { ExtensionPrompts } from "./extension-prompts"
import { PluginActionsListener } from "./plugin-actions"
import { PluginScopeContext, RenderPluginComponents } from "./plugin-components"
import { PluginClientEvents, PluginServerEvents, usePluginListen, usePluginSend } from "./logic/plugin-events"
import { isAllowedPluginPath, replaceExtensionItems } from "./logic/plugin-logic"
import { modalAfter, type PluginModal, pluginQuery } from "./logic/plugin-manager-logic"
import { PluginBoundary, PluginTrayHost } from "./plugin-tray"
import { PluginWebviewSlot } from "./plugin-webview"

/** Plugins with a page of their own in the menu */
export const pluginSidebarItemsAtom = atom<{ extensionId: string, label: string }[]>([])

const EVERY_PLUGIN = ""
const RESIZE_WAIT_MS = 400

/** Tells the plugins which page is open and lets them open another */
function usePluginScreen() {
    const send = usePluginSend()
    const router = useRouter()
    const queryClient = useQueryClient()
    const pathname = usePathname()
    const query = pluginQuery(useGlobalSearchParams())

    React.useEffect(() => {
        send(PluginClientEvents.ScreenChanged, { pathname, query }, EVERY_PLUGIN)
    }, [send, pathname, query])
    usePluginListen(PluginServerEvents.ScreenGetCurrent, EVERY_PLUGIN, (_, id) => {
        send(PluginClientEvents.ScreenChanged, { pathname, query }, id)
    })
    usePluginListen<{ path?: unknown } | null>(PluginServerEvents.ScreenNavigateTo, EVERY_PLUGIN, payload => {
        const path = payload?.path
        if (isAllowedPluginPath(path)) router.push(path)
    })
    usePluginListen(PluginServerEvents.ScreenReload, EVERY_PLUGIN, () => {
        void queryClient.invalidateQueries()
    })
}

function usePluginViewport() {
    const send = usePluginSend()
    const window = useWindowDimensions()
    const width = useDebounce(window.width, RESIZE_WAIT_MS)
    const height = useDebounce(window.height, RESIZE_WAIT_MS)

    React.useEffect(() => {
        send(PluginClientEvents.DOMViewportSize, { width, height }, EVERY_PLUGIN)
    }, [send, width, height])
    usePluginListen(PluginServerEvents.DOMGetViewportSize, EVERY_PLUGIN, (_, id) => {
        send(PluginClientEvents.DOMViewportSize, { width, height }, id)
    })
}

/** What plugins may use of the app: the clipboard and the marketplace address */
function usePluginServices() {
    const send = usePluginSend()
    const queryClient = useQueryClient()

    usePluginListen<{ text?: unknown } | null>(PluginServerEvents.DOMClipboardWrite, EVERY_PLUGIN, payload => {
        if (typeof payload?.text === "string") void copyToClipboard(payload.text)
    })
    usePluginListen<{ requestId: string }>(PluginServerEvents.MarketplaceGetURL, EVERY_PLUGIN, ({ requestId }, id) => {
        send(PluginClientEvents.MarketplaceGetURLResult, { requestId, url: getDefaultStore().get(marketplaceUrlAtom) }, id)
    })
    usePluginListen<{ url: string }>(PluginServerEvents.MarketplaceSetURL, EVERY_PLUGIN, ({ url }) => {
        getDefaultStore().set(marketplaceUrlAtom, url)
        void queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.EXTENSIONS.GetMarketplaceExtensions.key] })
    })
}

/** Keeps the menu entries; gives the plugins the core has unloaded since the list was read */
function useLoadedPlugins() {
    const send = usePluginSend()
    const setMenu = useSetAtom(pluginSidebarItemsAtom)
    const [unloaded, setUnloaded] = React.useState<ReadonlySet<string>>(() => new Set())

    React.useEffect(() => {
        send(PluginClientEvents.WebviewSidebarMounted, {}, EVERY_PLUGIN)
    }, [send])
    usePluginListen<{ label: string }>(PluginServerEvents.WebviewSidebar, EVERY_PLUGIN, ({ label }, id) => {
        setMenu(items => replaceExtensionItems(items, id, [{ label }]))
    })

    const onUnloaded = React.useCallback((id: string) => {
        setUnloaded(ids => new Set(ids).add(id))
        setMenu(items => replaceExtensionItems(items, id, undefined))
    }, [setMenu])
    const onLoaded = React.useCallback((id: string) => {
        setUnloaded(ids => new Set([...ids].filter(other => other !== id)))
    }, [])
    useWebsocketMessageListener<string>({ type: WSEvents.PLUGIN_UNLOADED, onMessage: onUnloaded })
    useWebsocketMessageListener<string>({ type: WSEvents.PLUGIN_LOADED, onMessage: onLoaded })

    const { data } = useExtensionList()
    return (data ?? []).filter(({ id, type }) => type === "plugin" && !unloaded.has(id))
}

/** Everything plugins can do in the app, once for all pages */
export function PluginManager() {
    usePluginScreen()
    usePluginViewport()
    usePluginServices()
    const plugins = useLoadedPlugins()

    return (
        <>
            {plugins.map(({ id, name }) => <PluginDialog key={id} extensionId={id} extensionName={name} />)}
            <PluginActionsListener />
            <PluginTrayHost />
            <PluginWebviewSlot slot="fixed" />
            <ExtensionPrompts />
        </>
    )
}

function PluginDialog({ extensionId, extensionName }: { extensionId: string, extensionName: string }) {
    const t = useTr()
    const send = usePluginSend()
    const [modal, setModal] = React.useState<PluginModal | null>(null)
    const scope = React.useMemo(() => ({ extensionId, extensionName }), [extensionId, extensionName])

    usePluginListen<PluginModal>(PluginServerEvents.ModalUpdated, extensionId, message => setModal(open => modalAfter(open, message)))

    if (!modal) return null
    return (
        <Sheet
            open
            onOpenChange={open => {
                if (open) return
                setModal(null)
                send(PluginClientEvents.ModalClosed, {}, extensionId)
            }}
            title={modal.title || extensionName}
            description={modal.description || undefined}
        >
            <PluginScopeContext value={scope}>
                <PluginBoundary t={t}>
                    <View className="gap-3">
                        {!!modal.components && <RenderPluginComponents data={modal.components} />}
                    </View>
                </PluginBoundary>
            </PluginScopeContext>
        </Sheet>
    )
}
