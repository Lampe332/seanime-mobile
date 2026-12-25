import type { AL_BaseAnime, AL_BaseManga } from "./anilist"
import type { Flags, Numbers, Texts } from "./base"
import type { HibikeTorrent_AnimeProviderSmartSearchFilter } from "./torrents"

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

export type Extension_Extension =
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

export type Extension_InvalidExtension = Texts<"id" | "path" | "reason"> & {
    extension: Extension_Extension
    code:
        | "invalid_manifest" | "invalid_payload" | "user_config_error" | "invalid_authorization"
        | "plugin_permissions_not_granted" | "invalid_semver_constraint"
    pluginPermissionDescription?: string
}

export type ExtensionRepo_UpdateData = Texts<"extensionID" | "manifestURI" | "version" | "payload">
export type ExtensionRepo_AllExtensions = {
    extensions?: Extension_Extension[]
    disabledExtensions?: Extension_Extension[]
    invalidExtensions?: Extension_InvalidExtension[]
    invalidUserConfigExtensions?: Extension_InvalidExtension[]
    hasUpdate?: ExtensionRepo_UpdateData[]
    unsafeExtensions?: Record<string, boolean>
}
export type ExtensionRepo_ExtensionInstallResponse = { message: string }
export type ExtensionRepo_RepositoryInstallResponse = { message: string; extensions?: Extension_Extension[] }
export type ExtensionRepo_ExtensionUserConfig = {
    userConfig?: UserConfig
    savedUserConfig?: { version: number; values?: Record<string, string> }
}
export type ExtensionRepo_StoredPluginSettingsData = {
    pinnedTrayPluginIds?: string[]
    pluginGrantedPermissions?: Record<string, string>
}

// Installed providers by kind

type Provider<Settings> = Texts<"id" | "name" | "lang"> & { settings?: Settings }

export type ExtensionRepo_AnimeTorrentProviderExtensionItem = Provider<Flags<"canSmartSearch" | "supportsAdult"> & {
    type: "main" | "special"
    smartSearchFilters?: HibikeTorrent_AnimeProviderSmartSearchFilter[]
}>
export type ExtensionRepo_MangaProviderExtensionItem = Provider<Flags<"supportsMultiScanlator" | "supportsMultiLanguage">>
export type ExtensionRepo_CustomSourceExtensionItem = Provider<Flags<"supportsAnime" | "supportsManga">> & {
    extensionIdentifier: number
}
export type ExtensionRepo_OnlinestreamProviderExtensionItem = Texts<"id" | "name" | "lang"> & {
    episodeServers?: string[]
    supportsDub: boolean
}
export type ExtensionRepo_PluginEpisodeTabExtensionItem = Texts<"id" | "name" | "tabName"> & { icon?: string }

type SourcePage<M> = Numbers<"page" | "totalPages" | "total"> & { media?: M[] }

export type HibikeCustomSource_ListAnimeResponse = SourcePage<AL_BaseAnime>
export type HibikeCustomSource_ListMangaResponse = SourcePage<AL_BaseManga>
