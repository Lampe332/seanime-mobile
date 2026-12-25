import type { AnilistAnime, AnilistManga } from "./anilist"
import type { Flags, Numbers, Texts } from "./base"
import type { TorrentSearchFilter } from "./torrents"

type UserConfig = {
    version: number
    requiresConfig: boolean
    fields?: (Texts<"name" | "label"> & {
        type: "text" | "switch" | "select"
        options?: Texts<"value" | "label">[]
        default?: string
    })[]
}

type PluginPermissions = {
    scopes?: string[]
    allow: {
        networkAccess: { allowedDomains?: string[]; reasoning?: string }
        unsafeFlags?: { flag: "dom-script-manipulation" | "dom-link-manipulation"; reason: string }[]
        readPaths?: string[]
        writePaths?: string[]
        commandScopes?: { command: string; description?: string; args?: Partial<Texts<"value" | "validator">>[] }[]
    }
}

export type ExtensionInfo =
    & Texts<"id" | "name" | "version" | "manifestURI" | "description" | "author" | "icon" | "website" | "readme" | "lang" | "payload">
    & Partial<Texts<"semverConstraint" | "notes" | "payloadURI">>
    & {
        language: "javascript" | "typescript" | "go"
        type: "anime-torrent-provider" | "manga-provider" | "onlinestream-provider" | "custom-source" | "plugin"
        permissions?: string[]
        userConfig?: UserConfig
        plugin?: { version: string; permissions?: PluginPermissions }
        isDevelopment?: boolean
    }

export type BrokenExtension = Texts<"id" | "path" | "reason"> & {
    extension: ExtensionInfo
    code:
        | "invalid_manifest" | "invalid_payload" | "user_config_error" | "invalid_authorization"
        | "plugin_permissions_not_granted" | "invalid_semver_constraint"
    pluginPermissionDescription?: string
}

export type ExtensionUpdate = Texts<"extensionID" | "manifestURI" | "version" | "payload">
export type ExtensionOverview = {
    extensions?: ExtensionInfo[]
    disabledExtensions?: ExtensionInfo[]
    invalidExtensions?: BrokenExtension[]
    invalidUserConfigExtensions?: BrokenExtension[]
    hasUpdate?: ExtensionUpdate[]
    unsafeExtensions?: Record<string, boolean>
}
export type ExtensionInstallResult = { message: string }
export type RepositoryInstallResult = { message: string; extensions?: ExtensionInfo[] }
export type ExtensionConfig = {
    userConfig?: UserConfig
    savedUserConfig?: { version: number; values?: Record<string, string> }
}
export type PluginSettings = {
    pinnedTrayPluginIds?: string[]
    pluginGrantedPermissions?: Record<string, string>
}

// Installed providers by kind

type Provider<Settings> = Texts<"id" | "name" | "lang"> & { settings?: Settings }

export type TorrentSourceInfo = Provider<Flags<"canSmartSearch" | "supportsAdult"> & {
    type: "main" | "special"
    smartSearchFilters?: TorrentSearchFilter[]
}>
export type MangaSourceInfo = Provider<Flags<"supportsMultiScanlator" | "supportsMultiLanguage">>
export type CustomSourceInfo = Provider<Flags<"supportsAnime" | "supportsManga">> & {
    extensionIdentifier: number
}
export type StreamSourceInfo = Texts<"id" | "name" | "lang"> & {
    episodeServers?: string[]
    supportsDub: boolean
}
export type EpisodeTabPlugin = Texts<"id" | "name" | "tabName"> & { icon?: string }

type SourcePage<M> = Numbers<"page" | "totalPages" | "total"> & { media?: M[] }

export type CustomSourceAnimePage = SourcePage<AnilistAnime>
export type CustomSourceMangaPage = SourcePage<AnilistManga>
