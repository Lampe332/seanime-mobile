// Stands in for index.ts in a build without the extension host (metro.config.js): the same names, no effect, nothing
// imported from this folder.
export function hostAvailable(): boolean {
    return false
}

export const hostClient = null

export function runHostSelftest(): Promise<void> {
    return Promise.resolve()
}

export function hostOnlinestreamProviders(_database?: unknown): Promise<never[]> {
    return Promise.resolve([])
}

export function hostMangaProviders(_database?: unknown): Promise<never[]> {
    return Promise.resolve([])
}

export function hostMangaProvider(_id: string): Promise<null> {
    return Promise.resolve(null)
}

export function isHostProvider(_id: string): boolean {
    return false
}

export function holdHost(): Promise<number> {
    return Promise.resolve(0)
}

export function releaseHost(): Promise<number> {
    return Promise.resolve(0)
}

export const HOST_ENDPOINTS = {}

export function registerHostRoutes(): never[] {
    return []
}

export function HostExtensionsSection(_props?: { className?: string }): null {
    return null
}

const NO_SOURCES: never[] = []

const NO_UPDATES = async () => 0

export function useCheckHostUpdates(): () => Promise<number> {
    return NO_UPDATES
}

export function useHostPickerSources(): never[] {
    return NO_SOURCES
}

export function useHostSourcesReady(): boolean {
    return true
}

export type HostBrowseHit = { id: string; title: string; image?: string; imageHeaders?: Record<string, string> }

/** Without the host there is no source list to browse */
export async function hostBrowse(_providerId: string, _kind: "anime" | "manga", _list: "popular" | "latest", _page: number): Promise<{ hits: HostBrowseHit[]; hasNextPage: boolean }> {
    throw new Error("The extension host is not part of this build")
}

export function isHostUnsupported(_error: unknown): boolean {
    return false
}
