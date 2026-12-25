import { useThemeColors } from "@/lib/theme/appearance"
import {
    addonLinkErrorText,
    addonNames,
    type StremioAddon,
    STREMIO_ADDONS_MAX,
    serverErrorOf,
    stremioErrorText,
    useAddStremioAddon,
    useRemoveStremioAddon,
    useStremioAddons,
    useUpdateStremioAddon,
} from "@/api/hooks/stremio.hooks"
import { PhoneSection } from "@/components/shared/phone-section"
import { Notice, RowGroup, TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { Dialog, Sheet, SheetGroup } from "@/components/ui/sheet/sheet"
import { SwitchRow } from "@/components/ui/switch/switch"
import { Muted, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import type { Translate } from "@/lib/language/app-language"
import { SheetAction, UrlField } from "@/features/extensions/extension-sheet-parts"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Trash from "lucide-react-native/icons/trash"
import React from "react"
import { Pressable, View } from "react-native"

/** The stream addons on the Installed tab: added by link, listed with name and host only, switched on and off, removed */
export function StreamAddonsSection({ t }: { t: Translate }) {
    const { data: addons, isError, refetch } = useStremioAddons()
    const unreadable = isError && !addons
    const [adding, setAdding] = React.useState(false)
    const [openId, setOpenId] = React.useState<string | null>(null)
    const list = addons ?? []
    const names = addonNames(list)
    const opened = list.find(addon => addon.id === openId) ?? null

    return (
        <PhoneSection title={t("Stream add-ons", "Stream-Addons")} count={unreadable ? undefined : list.length}
            note={t("Add-ons stay on this device and are not synced with your account.",
                "Addons bleiben auf diesem Gerät und werden nicht mit deinem Konto synchronisiert.")}
            action={unreadable ? undefined : <TextAction label={`+ ${t("Add", "Hinzufügen")}`} onPress={() => setAdding(true)} />}>
            {unreadable ? (
                <Notice text={t("The add-on list cannot be read.", "Die Addon-Liste lässt sich nicht lesen.")}>
                    <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void refetch()} />
                </Notice>
            ) : list.length ? (
                <RowGroup>
                    {list.map(addon => <AddonRow key={addon.id} t={t} addon={addon} name={names.get(addon.id) ?? addon.name} onPress={() => setOpenId(addon.id)} />)}
                </RowGroup>
            ) : (
                <View className="items-start gap-3 rounded-surface bg-sm-surface-raised p-4">
                    <Muted className="text-[13px] leading-[19px]">
                        {t("Add the link of a Stremio add-on that provides streams. It then works like a streaming source.",
                            "Füge den Link eines Stremio-Addons hinzu, das Streams liefert. Du nutzt es dann wie eine Streaming-Quelle.")}
                    </Muted>
                    <Button intent="secondary" onPress={() => setAdding(true)}>{t("Add add-on", "Addon hinzufügen")}</Button>
                </View>
            )}
            <AddAddonSheet t={t} open={adding} onOpenChange={setAdding} full={list.length >= STREMIO_ADDONS_MAX} explained={list.length === 0} />
            {!!opened && <AddonSheet t={t} addon={opened} name={names.get(opened.id) ?? opened.name} onClose={() => setOpenId(null)} />}
        </PhoneSection>
    )
}

function AddonRow({ t, addon, name, onPress }: { t: Translate, addon: StremioAddon, name: string, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={onPress}
            className="min-h-[68px] w-full flex-row items-center gap-3.5 bg-sm-surface-raised py-3 pl-4 pr-3 active:bg-sm-surface-control">
            <View className="min-w-0 flex-1">
                <Text className="font-semibold leading-[20px]" numberOfLines={1}>{name}</Text>
                <Muted className="text-[13px] leading-[19px] text-sm-text-muted" numberOfLines={1}>{addon.host}</Muted>
                <Muted className="text-xs text-sm-text-subtle" numberOfLines={1}>
                    {addon.version ? `v${addon.version} · ` : ""}{addon.enabled ? t("On", "An") : t("Off", "Aus")}
                </Muted>
            </View>
            <ChevronRight size={18} color={colors.smTextSubtle} />
        </Pressable>
    )
}

/** `explained`: the page already shows the sentence about addons (empty list), so the sheet does not repeat it */
function AddAddonSheet({ t, open, onOpenChange, full, explained }: {
    t: Translate, open: boolean, onOpenChange: (open: boolean) => void, full: boolean, explained: boolean,
}) {
    const { mutate: add, isPending } = useAddStremioAddon()
    const [url, setUrl] = React.useState("")
    const [error, setError] = React.useState<string | null>(null)

    const close = (next: boolean) => {
        if (!next) {
            setUrl("")
            setError(null)
        }
        onOpenChange(next)
    }

    const submit = () => {
        const link = url.trim()
        if (!link || isPending) return
        setError(null)
        add({ url: link }, {
            onSuccess: () => {
                setUrl("")
                toast.success(t("Add-on added", "Addon hinzugefügt"))
                onOpenChange(false)
            },
            onError: failure => setError(addonLinkErrorText(serverErrorOf(failure), t)),
        })
    }

    return (
        <Sheet open={open} onOpenChange={close} title={t("Add add-on", "Addon hinzufügen")} dense
            description={explained ? undefined : t("Add the link of a Stremio add-on that provides streams. It then works like a streaming source.",
                "Füge den Link eines Stremio-Addons hinzu, das Streams liefert. Du nutzt es dann wie eine Streaming-Quelle.")}>
            <SheetGroup>
                {full ? <Notice text={t("You can add up to 10 add-ons.", "Du kannst bis zu 10 Addons hinzufügen.")} /> : <>
                    <UrlField t={t} label={t("Add-on link (manifest.json)", "Addon-Link (manifest.json)")} value={url} onChange={value => {
                        setUrl(value)
                        setError(null)
                    }} placeholder="https://…/manifest.json" onSubmit={submit} error={error ?? undefined}
                        insecureHint={t("This link uses http without encryption. Others in your network could read it, including your keys. Use https when you can.",
                            "Dieser Link nutzt http ohne Verschlüsselung. Andere in deinem Netzwerk könnten ihn mitlesen, auch deine Schlüssel. Nutze https, wenn möglich.")} />
                    <Notice text={t("Add-on links often contain your keys. The app stores them securely and never shows them again.",
                        "Addon-Links enthalten oft deine Schlüssel. Die App speichert sie sicher und zeigt sie nicht wieder an.")} />
                    <Button intent="secondary" loading={isPending} disabled={!url.trim()} onPress={submit}>{t("Add add-on", "Addon hinzufügen")}</Button>
                </>}
            </SheetGroup>
        </Sheet>
    )
}

function AddonSheet({ t, addon, name, onClose }: { t: Translate, addon: StremioAddon, name: string, onClose: () => void }) {
    const { mutate: update, isPending: updating } = useUpdateStremioAddon()
    const { mutate: remove, isPending: removing } = useRemoveStremioAddon()
    const [confirmOpen, setConfirmOpen] = React.useState(false)
    const failed = (failure: unknown) => {
        const message = serverErrorOf(failure)
        if (message) toast.error(stremioErrorText(message, t))
    }

    return (
        <Sheet open onOpenChange={open => !open && onClose()} title={name} description={addon.host} dense>
            <SheetGroup>
                <SwitchRow label={t("Use this add-on", "Addon nutzen")} checked={addon.enabled} disabled={updating || removing}
                    onCheckedChange={enabled => update({ id: addon.id, enabled }, { onError: failed })} />
                <SheetAction icon={Trash} label={t("Remove add-on", "Addon entfernen")} tone="danger" busy={removing} disabled={updating}
                    onPress={() => setConfirmOpen(true)} />
            </SheetGroup>
            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen} title={t("Remove add-on?", "Addon entfernen?")}
                description={t("You can add it again later with its link.", "Du kannst es später mit seinem Link wieder hinzufügen.")}
                footer={<>
                    <Button intent="secondary" onPress={() => setConfirmOpen(false)}>{t("Cancel", "Abbrechen")}</Button>
                    <Button intent="danger" loading={removing} onPress={() => remove({ id: addon.id }, {
                        onSuccess: () => {
                            setConfirmOpen(false)
                            onClose()
                        },
                        onError: failed,
                    })}>{t("Remove", "Entfernen")}</Button>
                </>} />
        </Sheet>
    )
}
