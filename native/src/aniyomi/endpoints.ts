// geschrieben nach: Aniyomi-Plan Phase 2 (Routen-Tabelle), Form wie src/api/generated/endpoints.ts
// The addresses of the extension host's routes (core/routes.ts), for the hooks and the core's route check.
export const HOST_ENDPOINTS = {
    GetHostState: { key: "HOST-get-state", methods: ["GET"], endpoint: "/api/v1/aniyomi/state" },
    SetHostState: { key: "HOST-set-state", methods: ["POST"], endpoint: "/api/v1/aniyomi/state" },
    GetHostRepos: { key: "HOST-get-repos", methods: ["GET"], endpoint: "/api/v1/aniyomi/repos" },
    PreviewHostRepo: { key: "HOST-preview-repo", methods: ["POST"], endpoint: "/api/v1/aniyomi/repos/preview" },
    SaveHostRepo: { key: "HOST-save-repo", methods: ["POST"], endpoint: "/api/v1/aniyomi/repos" },
    DeleteHostRepo: { key: "HOST-delete-repo", methods: ["DELETE"], endpoint: "/api/v1/aniyomi/repos/{id}" },
    GetHostExtensions: { key: "HOST-get-extensions", methods: ["GET"], endpoint: "/api/v1/aniyomi/extensions" },
    InstallHostExtension: { key: "HOST-install-extension", methods: ["POST"], endpoint: "/api/v1/aniyomi/extensions/install" },
    RemoveHostExtension: { key: "HOST-remove-extension", methods: ["POST"], endpoint: "/api/v1/aniyomi/extensions/remove" },
    GetHostSettings: { key: "HOST-get-settings", methods: ["GET"], endpoint: "/api/v1/aniyomi/extensions/{pkg}/settings" },
    SetHostSetting: { key: "HOST-set-setting", methods: ["POST"], endpoint: "/api/v1/aniyomi/settings" },
} as const
