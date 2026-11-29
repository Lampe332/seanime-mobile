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
