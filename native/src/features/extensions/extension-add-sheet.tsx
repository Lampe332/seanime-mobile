import type { ExtensionOverview } from "@/api/types"
import { useExtensionManifest, useInstallExtension, useInstallRepository } from "@/api/hooks/extensions.hooks"
import { RowGroup } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { Sheet, SheetGroup } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { type Translate } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { SheetAction, UrlField, ExtensionIcon, BlockText, InsecureLinkHint, SourceCheckBlock } from "@/features/extensions/extension-sheet-parts"
import Check from "lucide-react-native/icons/check"
import Download from "lucide-react-native/icons/download"
import Store from "lucide-react-native/icons/store"
import React from "react"
import { ScrollView, View } from "react-native"
import { extensionMeta, extensionTypeLabel, sortExtensions } from "./logic/extensions-phone"
import { isInsecureAddress, linkOffer, repositoryInstallOutcome } from "./logic/extensions-screen"


/** Adds extensions from a manifest link or a whole repository; the marketplace is one tap away. */
export function AddExtensionSheet({ t, open, onOpenChange, all, onBrowseMarketplace }: {
    t: Translate
    open: boolean
    onOpenChange: (open: boolean) => void
    all: ExtensionOverview | undefined
    onBrowseMarketplace: () => void
}) {
    const colors = useThemeColors()
    const [manifestUrl, setManifestUrl] = React.useState("")
    const [repositoryUrl, setRepositoryUrl] = React.useState("")
    const { mutate: find, data: found, isPending: finding, isError: notFound, reset: resetFound } = useExtensionManifest(null)
    const { mutate: fromRepository, data: repository, isPending: importing, reset: resetRepository } = useInstallRepository()
    const { mutate: install, isPending: installing } = useInstallExtension()
    // The page gives the sheet a new key per opening, so links and results of the last visit are gone.

    const findManifest = () => {
        if (!manifestUrl.trim()) return void toast.warning(t("Paste a link first", "Füge zuerst einen Link ein"))
        find({ manifestUri: manifestUrl.trim() })
    }
    const loadRepository = (installAll: boolean) => {
        if (!repositoryUrl.trim()) return void toast.warning(t("Paste a link first", "Füge zuerst einen Link ein"))
        fromRepository({ repositoryUri: repositoryUrl.trim(), install: installAll }, {
            onSuccess: answer => {
                if (!installAll) return
                // the real count: the core lists the ones that failed (installRepository)
                const outcome = repositoryInstallOutcome(t, answer)
                toast[outcome.kind](outcome.text)
                if (outcome.kind === "success") onOpenChange(false)
            },
        })
    }
    const listed = sortExtensions(repository?.extensions ?? [])
    const offer = found ? linkOffer(all, found) : null

    return (
        <Sheet open={open} onOpenChange={onOpenChange} title={t("Add extensions", "Erweiterungen hinzufügen")} dense>
            <RowGroup>
                <SheetAction icon={Store} label={t("Browse the marketplace", "Im Marktplatz stöbern")} note={t("Streaming and manga sources, plugins", "Streaming- und Manga-Quellen, Plugins")}
                    onPress={onBrowseMarketplace} />
            </RowGroup>

            <SheetGroup title={t("From a link", "Über einen Link")}>
                <UrlField t={t} label={t("Link to the extension's manifest (.json)", "Link zum Manifest der Erweiterung (.json)")} value={manifestUrl}
                    onChange={value => {
                        setManifestUrl(value)
                        resetFound()
                    }} placeholder="https://…/manifest.json" onSubmit={findManifest}
                    error={notFound ? t("There is no extension behind this link. Check that it leads to the .json file.",
                        "Hinter diesem Link ist keine Erweiterung. Prüfe, ob er zur .json-Datei führt.") : undefined} />
                {!found && <Button intent="secondary" loading={finding} onPress={findManifest}>{t("Find extension", "Erweiterung suchen")}</Button>}
                {!!found && (
                    <View className="gap-3 rounded-surface bg-sm-surface-raised p-4">
                        <View className="flex-row items-center gap-3">
                            <ExtensionIcon extension={found} />
                            <View className="min-w-0 flex-1">
                                <Text className="font-semibold">{found.name}</Text>
                                <Text className="text-xs text-sm-text-muted">{[extensionTypeLabel(found.type, t), extensionMeta(found, t)].filter(Boolean).join(" · ")}</Text>
                            </View>
                        </View>
                        {!!found.description && <BlockText>{found.description}</BlockText>}
                        {!!offer && !isInsecureAddress(manifestUrl) && isInsecureAddress(found.payloadURI) && <InsecureLinkHint t={t} />}
                        {!!offer && <SourceCheckBlock key={found.manifestURI} t={t} extension={found} inset />}
                        {!offer
                            ? <View className="min-h-12 flex-row items-center justify-center gap-2"><Check size={18} color={colors.smTextMuted} /><Text className="font-semibold text-sm-text-muted">{t("Already installed", "Schon installiert")}</Text></View>
                            : <Button loading={installing} leftIcon={<Download size={18} color={colors.onBrand} />} onPress={() => install({ manifestUri: found.manifestURI || manifestUrl.trim() }, {
                                onSuccess: () => {
                                    toast.success(offer === "update"
                                        ? t(`Updated ${found.name || found.id}`, `${found.name || found.id} aktualisiert`)
                                        : t(`Installed ${found.name || found.id}`, `${found.name || found.id} installiert`))
                                    onOpenChange(false)
                                },
                            })}>{offer === "update" ? t("Update", "Aktualisieren") : t("Install", "Installieren")}</Button>}
                    </View>
                )}
            </SheetGroup>

            <SheetGroup title={t("From a repository", "Aus einem Repository")}
                intro={t("Lists every extension of a repository, then installs them all at once.", "Zeigt alle Erweiterungen eines Repositorys und installiert sie dann auf einmal.")}>
                <UrlField t={t} label={t("Link to the repository (.json)", "Link zum Repository (.json)")} value={repositoryUrl}
                    onChange={value => {
                        setRepositoryUrl(value)
                        resetRepository()
                    }} placeholder="https://…/index.json" onSubmit={() => loadRepository(false)} />
                {!repository && <Button intent="secondary" loading={importing} onPress={() => loadRepository(false)}>{t("Show extensions", "Erweiterungen anzeigen")}</Button>}
                {!!repository && (listed.length > 0 ? <>
                    <ScrollView nestedScrollEnabled style={{ maxHeight: 288 }} className="rounded-surface"
                        accessibilityLabel={t("Extensions in the repository", "Erweiterungen im Repository")}>
                        {/* this view takes the touch, so the sheet's own body never holds the drag back (sheet.tsx) */}
                        <View onStartShouldSetResponder={() => true} className="gap-0.5">
                            {listed.map(extension => (
                                <View key={extension.id} className="flex-row items-center gap-3 bg-sm-surface-raised px-4 py-2.5">
                                    <ExtensionIcon extension={extension} />
                                    <View className="min-w-0 flex-1">
                                        <Text className="font-semibold">{extension.name}</Text>
                                        <Text className="text-xs text-sm-text-muted">{extensionTypeLabel(extension.type, t)}</Text>
                                    </View>
                                </View>
                            ))}
                        </View>
                    </ScrollView>
                    {!isInsecureAddress(repositoryUrl) && listed.some(extension => isInsecureAddress(extension.manifestURI) || isInsecureAddress(extension.payloadURI))
                        && <InsecureLinkHint t={t} />}
                    <Button loading={importing} leftIcon={<Download size={18} color={colors.onBrand} />} onPress={() => loadRepository(true)}>
                        {t(`Install all ${listed.length}`, `Alle ${listed.length} installieren`)}
                    </Button>
                </> : <Muted>{repository.message || t("This repository has no extensions.", "Dieses Repository hat keine Erweiterungen.")}</Muted>)}
            </SheetGroup>
        </Sheet>
    )
}
