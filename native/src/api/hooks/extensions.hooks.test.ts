// Finding D3-1 (4.6.1): the settings of an extension asked "Discard changes?" although they had just been saved.
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { ExtensionRepo_ExtensionUserConfig } from "@/api/generated/types"
import { userConfigChanged } from "@/main/extensions/_lib/extensions-screen"
import { QueryClient } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ client: undefined as unknown }))
vi.mock("@/api/client/requests", () => ({ useServerMutation: (options: unknown) => options, useServerQuery: (options: unknown) => options }))
vi.mock("@tanstack/react-query", async original => ({ ...await original<typeof import("@tanstack/react-query")>(), useQueryClient: () => mocks.client }))
vi.mock("sonner-native", () => ({ toast: { success: () => undefined, error: () => undefined, info: () => undefined, warning: () => undefined } }))

import { useSaveExtensionUserConfig } from "./extensions.hooks"

describe("useSaveExtensionUserConfig", () => {
    it("after saving nothing counts as changed, a further change does", async () => {
        const client = new QueryClient()
        mocks.client = client
        const key = (id: string) => [API_ENDPOINTS.EXTENSIONS.GetExtensionUserConfig.key, id]
        const fields = [{ name: "quality", type: "text", label: "Quality", default: "720" }]
        const before = { userConfig: { version: 1, requiresConfig: false, fields }, savedUserConfig: { version: 1, values: { quality: "720" } } } as ExtensionRepo_ExtensionUserConfig
        client.setQueryData(key("one"), before)
        client.setQueryData(key("two"), before)
        const typed = { quality: "1080" }
        const changed = (id: string, values: Record<string, string>) => {
            const data = client.getQueryData<ExtensionRepo_ExtensionUserConfig>(key(id))
            return userConfigChanged(data?.userConfig?.fields, data?.savedUserConfig?.values, values)
        }
        expect(changed("one", typed)).toBe(true)

        const save = useSaveExtensionUserConfig() as unknown as { onSuccess: (answer: boolean, variables: unknown) => Promise<void> }
        await save.onSuccess(true, { id: "one", version: 1, values: typed })

        expect(changed("one", typed)).toBe(false)
        expect(changed("one", { quality: "480" })).toBe(true)
        expect(client.getQueryData(key("two"))).toBe(before)
    })
})
