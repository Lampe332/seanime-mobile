import type { PluginModalPayload } from "@/features/plugin/logic/plugin-events"

/** The page's parameters as a plugin gets them: "?a=1&b=2,3", or "" without any */
export function pluginQuery(params: Record<string, string | string[] | undefined>): string {
    const pairs = Object.entries(params).flatMap(([key, value]) =>
        value === undefined ? [] : [`${encodeURIComponent(key)}=${encodeURIComponent(Array.isArray(value) ? value.join(",") : value)}`])
    return pairs.length ? `?${pairs.join("&")}` : ""
}

export type PluginModal = Partial<PluginModalPayload>

/** The plugin's dialog after its message; an update alone never opens one */
export function modalAfter(open: PluginModal | null, message: PluginModal): PluginModal | null {
    if (message.action === "open") return message
    if (message.action === "close" || !open) return null
    return { ...open, ...message }
}

export type ExtensionPrompt = {
    id: string
    kind: string
    extension?: { id: string, name: string, icon?: string }
    action?: string
    resource?: string
    message?: string
    details?: string[]
    allowLabel?: string
    denyLabel?: string
    /** the core no longer waits for the answer */
    expired?: boolean
}

/** The waiting prompts, oldest first; the core sends the open ones again after a reconnect */
export function promptsAfter(queue: ExtensionPrompt[], prompt: ExtensionPrompt | null | undefined): ExtensionPrompt[] {
    if (!prompt?.id) return queue
    if (prompt.expired) return withoutPrompt(queue, prompt.id)
    return queue.some(({ id }) => id === prompt.id) ? queue : [...queue, prompt]
}

export function withoutPrompt(queue: ExtensionPrompt[], id: string): ExtensionPrompt[] {
    return queue.filter(prompt => prompt.id !== id)
}
