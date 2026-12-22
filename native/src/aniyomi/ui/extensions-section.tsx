// geschrieben nach: src/main/extensions/_screens/extensions-phone.tsx (PhoneSection, RowGroup) und extensions-phone-sheets.tsx (Sheet, UrlField, Block)
// The extensions screen's section for APK extensions: the switch, the warning on the first turn-on, the repos.
// One repo field for anime and manga (plan 11.4). Below the repos: the extension list (ui/extension-list.tsx).
import { PhoneSection } from "@/components/shared/phone-cards"
import { ActionRow, Facts, RowGroup, TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { Dialog, Sheet } from "@/components/ui/sheet/sheet"
import { SwitchRow } from "@/components/ui/switch/switch"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { type Translate, useTr } from "@/lib/app-language"
import { Block, BlockText, UrlField } from "@/main/extensions/_screens/extensions-phone-sheets"
import React from "react"
import { Keyboard, View } from "react-native"

import { type HostRepo, useDeleteHostRepo, useHostRepos, useHostState, usePreviewHostRepo, useSaveHostRepo, useSetHostState } from "../hooks"
import { ExtensionList } from "./extension-list"
import { alreadyAdded, confirmBody, formatFingerprint, hostOf, previewProblem, replacedAfterSave, repoActions, repoAddress, saveBody, sectionShown, switchStep } from "./section-logic"

type Adding = { url: string; replaceId?: string }

function statusOf(error: unknown): number | undefined {
    return (error as { response?: { status?: number } } | null)?.response?.status
}

export function ExtensionsSection({ className }: { className?: string }) {
    const t = useTr()
    const state = useHostState()
    const setState = useSetHostState()
    const enabled = state.data?.enabled === true
    const repos = useHostRepos(enabled)
    const [warning, setWarning] = React.useState(false)
    const [adding, setAdding] = React.useState<Adding | null>(null)
    const [removing, setRemoving] = React.useState<HostRepo | null>(null)

    if (!sectionShown(state.data)) return null

    const onSwitch = (next: boolean) => {
        const step = switchStep(next, state.data?.acknowledged === true)
        if (step.kind === "warn") setWarning(true)
        else setState.mutate(step.body)
    }
    const list = repos.data ?? []
    const trusted = list.filter(repo => !repo.blocked)
    const blocked = list.filter(repo => repo.blocked)

    return (
        <PhoneSection className={className} title={t("APK extensions", "APK-Erweiterungen")}
            action={enabled ? <TextAction label={`+ ${t("Add", "Hinzufügen")}`} onPress={() => setAdding({ url: "" })} accessibilityLabel={t("Add a repo", "Repo hinzufügen")} /> : undefined}>
            <View className="gap-3">
                <RowGroup>
                    <SwitchRow label={t("Use APK extensions", "APK-Erweiterungen nutzen")}
                        description={t("Extensions as APK files from repos you add, for anime and manga.", "Erweiterungen als APK-Dateien aus Repos, die du hinzufügst, für Anime und Manga.")}
                        checked={enabled} onCheckedChange={onSwitch} disabled={setState.isPending} />
                </RowGroup>
                {enabled && !repos.isLoading && list.length === 0 && (
                    <View className="items-start gap-3 rounded-surface bg-sm-surface-raised p-4">
                        <Text className="text-sm leading-[21px] text-sm-text-muted">{t("No repos yet. A repo lists the extensions you can install.", "Noch keine Repos. Ein Repo ist eine Liste mit Erweiterungen, die du installieren kannst.")}</Text>
                        <Button intent="secondary" onPress={() => setAdding({ url: "" })}>{t("Add a repo", "Repo hinzufügen")}</Button>
                    </View>
                )}
                {enabled && blocked.map(repo => (
                    <Block key={repo.id} title={repo.name} tone="danger" actions={
                        <View className="flex-row flex-wrap gap-2">
                            {repoActions(repo).map(action => action === "retrust"
                                ? <Button key={action} intent="secondary" onPress={() => setAdding({ url: repoAddress(repo), replaceId: repo.id })}>{t("Trust again", "Erneut vertrauen")}</Button>
                                : <Button key={action} intent="danger" onPress={() => setRemoving(repo)}>{t("Remove", "Entfernen")}</Button>)}
                        </View>
                    }>
                        <BlockText>{t("This repo is now signed with another key. Its extensions stay installed but get no updates until you trust the new key.", "Dieses Repo ist jetzt mit einem anderen Schlüssel signiert. Seine Erweiterungen bleiben installiert, bekommen aber keine Updates, bis du dem neuen Schlüssel vertraust.")}</BlockText>
                    </Block>
                ))}
                {enabled && trusted.length > 0 && (
                    <RowGroup>
                        {trusted.map(repo => (
                            <ActionRow key={repo.id} label={repo.name} note={hostOf(repoAddress(repo))} value={t("Remove", "Entfernen")} onPress={() => setRemoving(repo)} />
                        ))}
                    </RowGroup>
                )}
                {enabled && <ExtensionList t={t} hasRepos={list.length > 0} />}
            </View>
            <WarningDialog t={t} open={warning} busy={setState.isPending} onClose={() => setWarning(false)}
                onConfirm={() => setState.mutate(confirmBody(), { onSuccess: () => setWarning(false) })} />
            {adding && <AddRepoSheet key={adding.replaceId ?? "new"} t={t} adding={adding} onClose={() => setAdding(null)} />}
            {removing && <RemoveDialog key={removing.id} t={t} repo={removing} onClose={() => setRemoving(null)} />}
        </PhoneSection>
    )
}

function WarningDialog({ t, open, busy, onClose, onConfirm }: { t: Translate; open: boolean; busy: boolean; onClose: () => void; onConfirm: () => void }) {
    return (
        <Dialog open={open} onOpenChange={next => !next && onClose()} title={t("Before you turn this on", "Bevor du das einschaltest")}
            footer={<>
                <Button intent="secondary" wrapperClassName="grow" onPress={onClose}>{t("Cancel", "Abbrechen")}</Button>
                <Button intent="primary" wrapperClassName="grow" loading={busy} onPress={onConfirm}>{t("Turn on", "Einschalten")}</Button>
            </>}>
            <Text className="text-[15px] leading-[22.5px]">
                {t("APK extensions are programs by third parties. They run with this app's permissions and can access its data. Only add repos you trust. Seanime does not check or recommend any repos.",
                    "APK-Erweiterungen sind Programme von Dritten. Sie laufen mit den Rechten dieser App und können auf ihre Daten zugreifen. Füge nur Repos hinzu, denen du vertraust. Seanime prüft oder empfiehlt keine Repos.")}
            </Text>
        </Dialog>
    )
}

function RemoveDialog({ t, repo, onClose }: { t: Translate; repo: HostRepo; onClose: () => void }) {
    const remove = useDeleteHostRepo(repo.id)
    return (
        <Dialog open onOpenChange={next => !next && onClose()} title={t(`Remove ${repo.name}?`, `${repo.name} entfernen?`)}
            footer={<>
                <Button intent="secondary" wrapperClassName="grow" onPress={onClose}>{t("Cancel", "Abbrechen")}</Button>
                <Button intent="danger" wrapperClassName="grow" loading={remove.isPending} onPress={() => remove.mutate(undefined, { onSuccess: onClose })}>{t("Remove", "Entfernen")}</Button>
            </>}>
            <BlockText>{t("Extensions from this repo stay installed but get no more updates.", "Erweiterungen aus diesem Repo bleiben installiert, bekommen aber keine Updates mehr.")}</BlockText>
        </Dialog>
    )
}

function AddRepoSheet({ t, adding, onClose }: { t: Translate; adding: Adding; onClose: () => void }) {
    const [url, setUrl] = React.useState(adding.url)
    const preview = usePreviewHostRepo()
    const runPreview = preview.mutate
    const save = useSaveHostRepo()
    const shown = preview.data
    const replaced = shown ? replacedAfterSave(shown, adding.replaceId) : undefined
    const removeOld = useDeleteHostRepo(replaced ?? "")
    const { data: saved } = useHostRepos()
    const known = alreadyAdded(shown, saved, adding.replaceId)

    const show = React.useCallback((address: string) => {
        if (!address.trim()) return
        // the keyboard covered what to compare before trusting
        Keyboard.dismiss()
        runPreview({ url: address.trim() })
    }, [runPreview])
    React.useEffect(() => {
        if (adding.url) show(adding.url)
    }, [adding.url, show])

    // save first (trusting again overwrites in place); the old repo goes only after the save went through
    const trust = () => {
        if (!shown) return
        const done = () => {
            if (!adding.replaceId) toast.success(t("Repo added. Now install an extension.", "Repo hinzugefügt. Installiere jetzt eine Erweiterung."))
            onClose()
        }
        save.mutate(saveBody(shown, adding.replaceId), {
            onSuccess: () => replaced ? removeOld.mutate(undefined, { onSettled: done }) : done(),
        })
    }
    const busy = save.isPending || removeOld.isPending

    return (
        <Sheet open onOpenChange={next => !next && onClose()} title={adding.replaceId ? t("Trust a repo again", "Repo erneut vertrauen") : t("Add a repo", "Repo hinzufügen")}
            footer={shown
                ? <Button loading={busy} disabled={known} onPress={trust}>{t("Trust and add", "Vertrauen und hinzufügen")}</Button>
                : <Button intent="secondary" loading={preview.isPending} disabled={!url.trim()} onPress={() => show(url)}>{t("Show repo", "Repo anzeigen")}</Button>}>
            <UrlField t={t} label={t("Repo address", "Repo-Adresse")} value={url} placeholder="https://"
                onChange={next => {
                    setUrl(next)
                    // a load still running too: its repo would appear under the changed address
                    if (!preview.isIdle) preview.reset()
                }}
                onSubmit={() => show(url)} error={known ? previewProblem(409, t) : preview.error ? previewProblem(statusOf(preview.error), t) ?? t("The repo could not be loaded from this address. Check the link.", "Von dieser Adresse ließ sich kein Repo laden. Prüf den Link.") : undefined} />
            {shown && (
                <View className="gap-3">
                    <Text className="text-[17px] font-semibold leading-[24px]">{shown.name}</Text>
                    <Facts items={[
                        ...(shown.website ? [{ label: t("Website", "Website"), value: hostOf(shown.website) }] : []),
                        { label: t("Signing key", "Signaturschlüssel"), value: <Text selectable className="font-mono text-[13px] leading-[19px]">{formatFingerprint(shown.fingerprint)}</Text> },
                        { label: t("Extensions", "Erweiterungen"), value: String(shown.count) },
                    ]} />
                    {save.isError && <BlockText>{t("Saving did not work. The repo stays as it was.", "Speichern hat nicht geklappt. Das Repo bleibt, wie es war.")}</BlockText>}
                    <BlockText>{t("Compare the signing key with the one the repo's makers publish. If the key changes later, the repo is blocked until you trust it again.", "Vergleiche den Signaturschlüssel mit dem, den die Macher des Repos veröffentlichen. Ändert sich der Schlüssel später, wird das Repo gesperrt, bis du ihm erneut vertraust.")}</BlockText>
                </View>
            )}
        </Sheet>
    )
}
