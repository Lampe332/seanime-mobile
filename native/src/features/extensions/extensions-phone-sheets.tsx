import { browseHref } from "@/features/extensions/logic/source-browse"
import type { ExtensionInfo, BrokenExtension, ExtensionUpdate } from "@/api/types"
import {
    useExtensionManifest, useAllowPluginPermissions, useInstallExtension, useReloadExtension, useSetExtensionDisabled, useUninstallExtension,
} from "@/api/hooks/extensions.hooks"
import { RowGroup } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Dialog, Sheet } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { type Translate, tr } from "@/lib/language/app-language"
import { openInAppBrowser } from "@/lib/helpers/browser"
import { useRouter } from "@/lib/nav/navigation"
import { useThemeColors } from "@/lib/theme/appearance"
import { useWebsocketMessageListener } from "@/state/handle-websockets"
import { ExtensionIcon, Block, BlockText, MONO, SheetAction, InsecureLinkHint, SourceCheckBlock } from "@/features/extensions/extension-sheet-parts"
import capitalize from "lodash/capitalize"
import Book from "lucide-react-native/icons/book"
import Check from "lucide-react-native/icons/check"
import Code from "lucide-react-native/icons/code"
import Download from "lucide-react-native/icons/download"
import Globe from "lucide-react-native/icons/globe"
import Power from "lucide-react-native/icons/power"
import RefreshCcw from "lucide-react-native/icons/refresh-ccw"
import RotateCw from "lucide-react-native/icons/rotate-cw"
import Search from "lucide-react-native/icons/search"
import Settings2 from "lucide-react-native/icons/settings-2"
import ShieldCheck from "lucide-react-native/icons/shield-check"
import Trash2 from "lucide-react-native/icons/trash"
import React from "react"
import { ScrollView, View } from "react-native"
import { extensionLanguageLabel, extensionMeta, extensionTypeLabel, invalidReasonLabel, parsePermissionDescription } from "./logic/extensions-phone"
import { isInsecureAddress } from "./logic/extensions-screen"


/** Grants a plugin's permissions in two steps: the first request makes the server send a challenge over the websocket, the second answers it. */
function usePluginPermissionGrant(id: string | undefined) {
    const { mutate: grantPluginPermissions, isPending } = useAllowPluginPermissions()
    const pendingGrantRef = React.useRef(false)

    useWebsocketMessageListener<string>({
        type: "grant-plugin-permission-check",
        onMessage: message => {
            // message format: {extensionId}$$${challengeID}:{code}
            if (!!id && message.startsWith(id) && pendingGrantRef.current) {
                pendingGrantRef.current = false
                const token = message.split("$$$")?.[1] || ""
                grantPluginPermissions({ id, clientId: "CODE:" + token })
            }
        },
    })

    function grant() {
        if (!id) return void toast.error(tr("Extension has no ID", "Die Erweiterung hat keine ID"))
        pendingGrantRef.current = true
        grantPluginPermissions({ id, clientId: "" })
    }

    return { grant, isGranting: isPending }
}

/** Type and meta line under the sheet's title: the sheet's description, the icon sits in the title */
function sheetHeadLine(extension: ExtensionInfo, t: Translate) {
    return [extensionTypeLabel(extension.type, t), extensionMeta(extension, t)].filter(Boolean).join(" · ")
}

/** Label left, value right; links and long IDs on their own line, read from the left */
function FactList({ extension, t }: { extension: ExtensionInfo, t: Translate }) {
    const builtin = extension.manifestURI === "builtin"
    const facts: [string, string][] = [
        [t("Type", "Art"), extensionTypeLabel(extension.type, t)],
        [t("Content language", "Sprache der Inhalte"), extensionLanguageLabel(extension.lang, t)],
        [t("Author", "Autor"), builtin ? "" : extension.author],
        [t("Version", "Version"), extension.version],
        [t("Written in", "Geschrieben in"), extension.language ? capitalize(extension.language) : ""],
        ["ID", extension.id],
        [t("Manifest", "Manifest"), builtin ? "" : extension.manifestURI],
    ]
    return (
        <View className="gap-0.5 overflow-hidden rounded-surface">
            {facts.filter(([, value]) => !!value).map(([label, value]) => {
                const long = value.length > 28
                return (
                    <View key={label} className="flex-row flex-wrap justify-between gap-x-4 gap-y-0.5 bg-sm-surface-raised px-4 py-3">
                        {/* the page's line height 1.5: dt 19.5, dd 21 (a row is 45dp, the value sits 1.5dp lower) */}
                        <Text className="text-[13px] leading-[19.5px] text-sm-text-muted">{label}</Text>
                        <Text selectable className={cn(long ? "w-full text-[13px] leading-[19.5px]" : "ml-auto text-right text-sm leading-[21px]")}>{value}</Text>
                    </View>
                )
            })}
        </View>
    )
}

function AboutText({ extension, t }: { extension: ExtensionInfo, t: Translate }) {
    return <>
        {!!extension.description && <Text className="leading-[23px]">{extension.description}</Text>}
        {!!extension.notes && (
            <View className="gap-1">
                <Text className="text-sm font-bold">{t("Notes", "Hinweise")}</Text>
                <Text className="text-sm leading-[21px] text-sm-text-muted">{extension.notes}</Text>
            </View>
        )}
    </>
}

/** What the sheet of one extension can open over itself: its preferences or its code (all, read-only or a diff) */
export type ExtensionSubSheet = { kind: "preferences" } | { kind: "code", readOnly: boolean, diff?: string }

type ExtensionSheetProps = {
    t: Translate
    open: boolean
    onOpenChange: (open: boolean) => void
    extension: ExtensionInfo
    /** set when the extension failed to load or waits for permissions */
    invalid?: BrokenExtension
    userConfigError?: BrokenExtension
    updateData?: ExtensionUpdate
    disabled?: boolean
    unsafe?: boolean
    /** opens preferences or code; the page closes this sheet meanwhile and opens it again after */
    onSubSheet: (sheet: ExtensionSubSheet) => void
}

/** Everything about one installed extension: what needs doing first (permissions, errors, an update), then its actions and facts. */
export function ExtensionSheet(props: ExtensionSheetProps) {
    const colors = useThemeColors()
    const { t, extension, invalid, userConfigError, updateData, disabled, unsafe, onSubSheet } = props
    const router = useRouter()
    const builtin = extension.manifestURI === "builtin"
    const waitsForPermission = invalid?.code === "plugin_permissions_not_granted"
    const broken = !!invalid && !waitsForPermission
    // An extension that failed to load can only be updated or removed when its manifest is known.
    const manageable = !builtin && (!invalid || (!!extension.id && !!extension.manifestURI))

    const { mutate: uninstall, isPending: uninstalling } = useUninstallExtension()
    const { mutate: fetchLatest, data: latest, isPending: checking, reset: resetLatest } = useExtensionManifest(extension.id)
    const { mutate: reload, isPending: reloading } = useReloadExtension()
    const { mutate: setDisabled, isPending: toggling } = useSetExtensionDisabled()
    const { mutate: install, isPending: updating } = useInstallExtension()
    const { grant, isGranting } = usePluginPermissionGrant(waitsForPermission ? extension.id : undefined)
    const [confirmOpen, setConfirmOpen] = React.useState(false)

    const announce = React.useRef(false)
    React.useEffect(() => {
        if (!latest || !announce.current) return
        announce.current = false
        if (latest.version !== extension.version) toast.success(t(`Version ${latest.version} is available`, `Version ${latest.version} ist verfügbar`))
        else toast.info(t("This extension is up to date", "Diese Erweiterung ist aktuell"))
    }, [latest, extension.version, t])

    const fetchedNewer = !!latest && latest.version !== extension.version
    const newVersion = fetchedNewer ? latest!.version : updateData?.version
    const diff = updateData?.payload || (fetchedNewer ? latest!.payload : "")
    const busy = uninstalling || toggling || updating

    const installUpdate = () => install({ manifestUri: (fetchedNewer && latest!.manifestURI) || updateData?.manifestURI || extension.manifestURI }, {
        onSuccess: () => {
            // in the app language: the core's message is English ("Successfully installed Nyaa")
            toast.success(t(`Updated ${extension.name || extension.id}`, `${extension.name || extension.id} aktualisiert`))
            resetLatest()
        },
    })

    return (
        <Sheet open={props.open} onOpenChange={props.onOpenChange} title={extension.name || extension.id} titleIcon={<ExtensionIcon extension={extension} large />} description={sheetHeadLine(extension, t)} dense>

            {/* without the server no plugin runs and none can be granted */}
            {false && (
                <Block tone="warning" title={t("Permissions required", "Erlaubnis nötig")} actions={<>
                    <Button intent="secondary" wrapperClassName="grow" onPress={() => onSubSheet({ kind: "code", readOnly: true })}>{t("View code", "Code ansehen")}</Button>
                    <Button wrapperClassName="grow-[2]" loading={isGranting} leftIcon={<ShieldCheck size={18} color={colors.onBrand} />} onPress={grant}>{t("Grant permissions", "Erlauben")}</Button>
                </>}>
                    <BlockText>{t(`${extension.name} asks for these permissions:`, `${extension.name} möchte diese Rechte:`)}</BlockText>
                    <View className="gap-2 rounded-surface-sm bg-sm-surface-sunken p-3">
                        {parsePermissionDescription(invalid?.pluginPermissionDescription).map((line, index) => line.kind === "item"
                            ? <View key={index} className="gap-px"><Text className="text-sm font-semibold">{line.label}</Text>{!!line.value && <BlockText>{line.value}</BlockText>}</View>
                            : <Text key={index} className={cn("text-sm leading-[21px]", line.kind === "warning" ? "font-semibold text-sm-warning" : "text-sm-text-muted")}>{line.text}</Text>)}
                    </View>
                    {unsafe && <Text className="text-[13px] leading-[19.5px] text-sm-warning">{t("This plugin has far-reaching permissions. Seanime Mobile can't guarantee that it is safe to use.",
                        "Dieses Plugin hat weitreichende Rechte. Seanime Mobile kann nicht garantieren, dass es sicher ist.")}</Text>}
                </Block>
            )}

            {broken && (
                <Block tone="danger" title={invalidReasonLabel(invalid?.code, t)}>
                    <BlockText>{t("Seanime Mobile could not load this extension. If you aren't sure what this means, contact its author.",
                        "Seanime Mobile konnte diese Erweiterung nicht laden. Wenn du nicht weißt, was das heißt, frag ihren Autor.")}</BlockText>
                    {!!invalid?.reason && (
                        <ScrollView nestedScrollEnabled style={{ maxHeight: 192 }} className="rounded-surface-sm bg-sm-surface-sunken" contentContainerClassName="p-3">
                            <Text selectable style={MONO} className="text-xs leading-[18px] text-sm-danger">{invalid.reason}</Text>
                        </ScrollView>
                    )}
                    {!!invalid?.path && <Text selectable className="text-xs text-sm-text-subtle">{invalid.path}</Text>}
                </Block>
            )}

            {!!newVersion && !builtin && (
                <Block title={t(`Version ${newVersion} is available`, `Version ${newVersion} ist verfügbar`)} actions={<>
                    {!!diff && <Button intent="secondary" wrapperClassName="grow" onPress={() => onSubSheet({ kind: "code", readOnly: true, diff })}>{t("View changes", "Änderungen")}</Button>}
                    <Button wrapperClassName="grow-[2]" loading={updating} leftIcon={<Download size={18} color={colors.onBrand} />} onPress={installUpdate}>{t("Update", "Aktualisieren")}</Button>
                </>}>
                    {!!extension.version && <BlockText>{t(`Installed: ${extension.version}`, `Installiert: ${extension.version}`)}</BlockText>}
                    {unsafe && <Text className="text-[13px] leading-[19.5px] text-sm-warning">{t("Has far-reaching permissions: check the changes before you update.", "Hat weitreichende Rechte: prüf die Änderungen vor dem Update.")}</Text>}
                </Block>
            )}

            {disabled && (
                <View className="rounded-surface bg-sm-surface-raised px-4 py-3">
                    <BlockText>{t("Turned off. Turn it on to use it again.", "Ausgeschaltet. Schalte sie ein, um sie wieder zu nutzen.")}</BlockText>
                </View>
            )}

            <AboutText extension={extension} t={t} />

            <RowGroup>
                {!!extension.userConfig && !invalid && <SheetAction icon={Settings2} label={t("Settings", "Einstellungen")} onPress={() => onSubSheet({ kind: "preferences" })}
                    note={userConfigError ? t("Needs setup before it can be used", "Muss eingerichtet werden") : undefined} tone={userConfigError ? "warning" : undefined} />}
                {(extension.type === "onlinestream-provider" || extension.type === "manga-provider") && <SheetAction icon={Search} label={t("Browse", "Durchstöbern")}
                    onPress={() => {
                        props.onOpenChange(false)
                        router.push(browseHref({ provider: extension.id, kind: extension.type === "manga-provider" ? "manga" : "anime", apk: false, name: extension.name }))
                    }} />}
                {manageable && !!extension.manifestURI && <SheetAction icon={RefreshCcw} label={t("Check for updates", "Nach Updates suchen")} busy={checking}
                    onPress={() => {
                        announce.current = true
                        fetchLatest({ manifestUri: extension.manifestURI })
                    }} />}
                {!builtin && !disabled && !waitsForPermission && <SheetAction icon={RotateCw} label={t("Reload", "Neu laden")} busy={reloading}
                    onPress={() => reload({ id: extension.id })} />}
                {!builtin && !waitsForPermission && <SheetAction icon={Code} label={t("Code", "Code")} note={t("View and edit", "Ansehen und bearbeiten")}
                    onPress={() => onSubSheet({ kind: "code", readOnly: false })} />}
                {!!extension.readme && <SheetAction icon={Book} label={t("Documentation", "Dokumentation")} onPress={() => openInAppBrowser(extension.readme!)} />}
                {!!extension.website && <SheetAction icon={Globe} label={t("Website", "Website")} onPress={() => openInAppBrowser(extension.website!)} />}
                {manageable && !invalid && <SheetAction icon={Power} label={disabled ? t("Turn on", "Einschalten") : t("Turn off", "Ausschalten")} busy={toggling} disabled={busy}
                    onPress={() => setDisabled({ id: extension.id, disabled: !disabled })} />}
                {manageable && <SheetAction icon={Trash2} label={t("Uninstall", "Deinstallieren")} tone="danger" busy={uninstalling} disabled={busy}
                    onPress={() => setConfirmOpen(true)} />}
            </RowGroup>

            <FactList extension={extension} t={t} />

            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen} title={t(`Uninstall ${extension.name}?`, `${extension.name} deinstallieren?`)}
                description={t("Its code and settings are removed. This can't be undone.", "Code und Einstellungen werden entfernt. Das lässt sich nicht rückgängig machen.")}
                footer={<>
                    <Button intent="secondary" onPress={() => setConfirmOpen(false)}>{t("Cancel", "Abbrechen")}</Button>
                    <Button intent="danger" onPress={() => {
                        setConfirmOpen(false)
                        uninstall({ id: extension.id }, { onSuccess: () => {
                            toast.success(t(`Uninstalled ${extension.name || extension.id}`, `${extension.name || extension.id} deinstalliert`))
                            props.onOpenChange(false)
                        } })
                    }}>{t("Uninstall", "Deinstallieren")}</Button>
                </>} />
        </Sheet>
    )
}

/** The marketplace's view of one extension, with its install action. */
export function MarketplaceSheet({ t, open, onOpenChange, extension, installed }: {
    t: Translate
    open: boolean
    onOpenChange: (open: boolean) => void
    extension: ExtensionInfo
    installed: boolean
}) {
    const colors = useThemeColors()
    const { mutate: install, isPending: installing } = useInstallExtension()
    return (
        <Sheet open={open} onOpenChange={onOpenChange} title={extension.name || extension.id} titleIcon={<ExtensionIcon extension={extension} large />} description={sheetHeadLine(extension, t)} dense
            footer={installed
                ? <View className="min-h-12 flex-1 flex-row items-center justify-center gap-2"><Check size={18} color={colors.smTextMuted} /><Text className="font-semibold text-sm-text-muted">{t("Installed", "Installiert")}</Text></View>
                : <Button size="lg" wrapperClassName="flex-1" loading={installing} leftIcon={<Download size={18} color={colors.onBrand} />}
                    onPress={() => install({ manifestUri: extension.manifestURI }, { onSuccess: () => toast.success(t(`Installed ${extension.name || extension.id}`, `${extension.name || extension.id} installiert`)) })}>
                    {t("Install", "Installieren")}
                </Button>}>
            {!installed && (isInsecureAddress(extension.manifestURI) || isInsecureAddress(extension.payloadURI)) && <InsecureLinkHint t={t} />}
            <AboutText extension={extension} t={t} />
            {(!!extension.readme || !!extension.website) && (
                <RowGroup>
                    {!!extension.readme && <SheetAction icon={Book} label={t("Documentation", "Dokumentation")} onPress={() => openInAppBrowser(extension.readme!)} />}
                    {!!extension.website && <SheetAction icon={Globe} label={t("Website", "Website")} onPress={() => openInAppBrowser(extension.website!)} />}
                </RowGroup>
            )}
            <FactList extension={extension} t={t} />
            {!installed && <SourceCheckBlock t={t} extension={extension} />}
        </Sheet>
    )
}
