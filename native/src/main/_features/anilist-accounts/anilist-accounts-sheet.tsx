import { coreSendWaitingChanges, coreWaitingForAnilistAccount } from "@/api/client/core-switch"
import { useLogin, useLogout } from "@/api/hooks/auth.hooks"
import { Sheet, SheetGroup } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { adoptSignedInAccount, anilistAccounts, anilistAccountsOpenAtom, fetchAnilistViewer, identityOf } from "@/lib/anilist/anilist-accounts-app"
import { type SavedAnilistAccount, sameAccount } from "@/lib/anilist/anilist-accounts"
import { useTr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { colors } from "@/lib/theme/tokens"
import { MobileAnilistLogin } from "@/main/_features/navigation/anilist-login-mobile"
import { useCurrentUser } from "@/main/_hooks/use-server-status"
import { ConfirmSheet, LinkRow } from "@/main/settings/_components/settings-kit"
import { settingsHref } from "@/main/settings/_lib/settings-phone"
import { Image } from "expo-image"
import { useAtom, useSetAtom } from "jotai"
import Check from "lucide-react-native/icons/check"
import UserRound from "lucide-react-native/icons/user-round"
import X from "lucide-react-native/icons/x"
import React from "react"
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native"

/*
 * AniList accounts (4.6.0, Nick): opened from the head of the More panel and Settings › Account. The saved accounts (the
 * active one checked, a tap switches), "Add another account" (the PIN sign-in), "Sign out" and "Remove" per account.
 * A switch signs in with the saved token like the login sheet does (auth.hooks.ts useLogin): the core forgets the old
 * account's lists (core/anilist/auth.ts) and the collections load again. Changes still waiting for AniList belong to the
 * old account: they are sent first, and only when some of them still cannot go out the switch waits (the core drops a
 * change of another AniList account, changes.ts). MAL changes keep their MAL account and never hold a switch up. A token
 * AniList turns away marks the account "sign in again" and the app stays where it is.
 */
export function AnilistAccountsSheet() {
    const t = useTr()
    const router = useRouter()
    const [open, setOpen] = useAtom(anilistAccountsOpenAtom)
    const user = useCurrentUser()
    const viewer = user && !user.isSimulated ? user.viewer : undefined
    const [accounts, setAccounts] = React.useState<SavedAnilistAccount[]>([])
    const [busy, setBusy] = React.useState<string | null>(null)
    const [signIn, setSignIn] = React.useState(false)
    const [confirmSignOut, setConfirmSignOut] = React.useState(false)
    const [removing, setRemoving] = React.useState<SavedAnilistAccount | null>(null)
    const { mutateAsync: login } = useLogin({ quietFailure: true })
    const { mutate: logout } = useLogout()
    const refresh = React.useCallback(() => setAccounts(anilistAccounts.list()), [])
    const active = identityOf(viewer)
    const isActive = (account: SavedAnilistAccount) => !!active && sameAccount(account, active)

    React.useEffect(() => {
        if (!open) return
        void adoptSignedInAccount(viewer).then(refresh)
    }, [open, viewer, refresh])

    const startSignIn = () => {
        setOpen(false)
        setSignIn(true)
    }

    const switchTo = async (account: SavedAnilistAccount) => {
        if (busy || isActive(account)) return
        if (account.needsSignIn) return startSignIn()
        setBusy(account.name)
        try {
            // the old account's changes go out first; only what still waits for it would be lost by the switch
            await coreSendWaitingChanges().catch(() => undefined)
            const waiting = active ? await coreWaitingForAnilistAccount().catch(() => 0) : 0
            if (waiting > 0) {
                toast.error(t(`${waiting} changes of ${active!.name} are still waiting for AniList`, `${waiting} Änderungen von ${active!.name} warten noch auf AniList`), {
                    description: t("AniList is not reachable right now. They would be lost in another account, so switch once they are sent.",
                        "AniList ist gerade nicht erreichbar. In einem anderen Konto gingen sie verloren, wechsle also, sobald sie gesendet sind."),
                })
                return
            }
            const result = await anilistAccounts.switchTo(account, async token => {
                try {
                    const status = await login({ token })
                    // the viewer the core signed in with this token; asked again if the answer has none
                    return identityOf(status?.user?.viewer) ?? await fetchAnilistViewer(token) ?? { id: account.id, name: account.name, avatar: account.avatar }
                } catch (error) {
                    const status = (error as { response?: { status?: number } })?.response?.status
                    return status === 401 || status === 403 ? "invalid" : "failed"
                }
            })
            if (result === "ok") {
                toast.success(t(`Switched to ${account.name}`, `Zu ${account.name} gewechselt`))
                setOpen(false)
            } else if (result === "failed") {
                toast.error(t("AniList could not be reached. Try again.", "AniList ist nicht erreichbar. Versuch es noch einmal."))
            } else {
                toast.error(t(`AniList no longer accepts the sign-in of ${account.name}`, `AniList nimmt die Anmeldung von ${account.name} nicht mehr an`), {
                    description: t("The account stays saved. Sign in again to use it.", "Das Konto bleibt gespeichert. Melde dich neu an, um es zu nutzen."),
                })
            }
        } finally {
            setBusy(null)
            refresh()
        }
    }

    const signOut = () => {
        logout(undefined, { onSuccess: () => anilistAccounts.signOut() })
        setOpen(false)
    }

    const remove = async (account: SavedAnilistAccount) => {
        if (isActive(account)) signOut()
        await anilistAccounts.remove(account)
        refresh()
    }

    return (
        <>
            <Sheet open={open} onOpenChange={setOpen} title={t("AniList accounts", "AniList-Konten")}>
                <SheetGroup>
                    <View className="overflow-hidden rounded-[16px] gap-0.5">
                        {accounts.map(account => (
                            <AccountRow key={account.id ?? account.name} account={account} active={isActive(account)} busy={busy === account.name}
                                onPress={() => void switchTo(account)} onRemove={() => setRemoving(account)} />
                        ))}
                        <LinkRow label={accounts.length > 0 ? t("Add another account", "Weiteres Konto hinzufügen") : t("Sign in with AniList", "Mit AniList anmelden")}
                            tone="accent" onPress={startSignIn}
                            note={accounts.length > 0 ? undefined : t("Your list and progress live in your AniList account.", "Liste und Fortschritt liegen in deinem AniList-Konto.")} />
                        {!!active && <LinkRow label={t("Sign out", "Abmelden")} tone="danger" chevron={false} onPress={() => setConfirmSignOut(true)}
                            note={t("Saved accounts stay here.", "Gespeicherte Konten bleiben hier.")} />}
                    </View>
                </SheetGroup>
                <SheetGroup>
                    <View className="overflow-hidden rounded-[16px]">
                        <LinkRow label={t("Seanime account and sync", "Seanime-Konto und Sync")} onPress={() => {
                            setOpen(false)
                            router.push(settingsHref("account"))
                        }} />
                    </View>
                </SheetGroup>
            </Sheet>
            <ConfirmSheet open={confirmSignOut} onOpenChange={setConfirmSignOut} title={t("Sign out of AniList?", "Von AniList abmelden?")}
                text={t("The app falls back to the local account. Your saved accounts and your sync account stay.",
                    "Die App wechselt zum lokalen Konto. Deine gespeicherten Konten und dein Sync-Konto bleiben.")}
                action={t("Sign out", "Abmelden")} danger onConfirm={signOut} />
            <ConfirmSheet open={!!removing} onOpenChange={next => !next && setRemoving(null)}
                title={t(`Remove ${removing?.name ?? ""}?`, `${removing?.name ?? ""} entfernen?`)}
                text={removing && isActive(removing)
                    ? t("This signs you out and forgets the saved sign-in on this device.", "Das meldet dich ab und vergisst die gespeicherte Anmeldung auf diesem Gerät.")
                    : t("The saved sign-in is forgotten on this device. Your lists stay on AniList.", "Die gespeicherte Anmeldung wird auf diesem Gerät vergessen. Deine Listen bleiben auf AniList.")}
                action={t("Remove", "Entfernen")} danger onConfirm={() => removing && void remove(removing)} />
            <MobileAnilistLogin open={signIn} onOpenChange={setSignIn} />
        </>
    )
}

function AccountRow({ account, active, busy, onPress, onRemove }: {
    account: SavedAnilistAccount
    active: boolean
    busy: boolean
    onPress: () => void
    onRemove: () => void
}) {
    const t = useTr()
    const note = account.needsSignIn ? t("Sign in again", "Neu anmelden") : active ? t("Active", "Aktiv") : t("Tap to switch", "Tippen zum Wechseln")
    return (
        <View className="min-h-[60px] w-full flex-row items-center bg-sm-surface-raised">
            <Pressable accessibilityRole="button" accessibilityState={{ selected: active, busy }} accessibilityLabel={`${account.name}, ${note}`}
                onPress={onPress} className="min-h-[60px] flex-1 flex-row items-center gap-3 py-2.5 pl-4 pr-2 active:bg-sm-surface-control">
                {account.avatar
                    ? <Image source={account.avatar} accessibilityIgnoresInvertColors contentFit="cover" style={styles.avatar} />
                    : <View className="h-9 w-9 items-center justify-center rounded-full bg-sm-surface-control"><UserRound size={18} color={colors.smTextMuted} /></View>}
                <View className="min-w-0 flex-1">
                    <Text numberOfLines={1} className="text-base font-semibold">{account.name}</Text>
                    <Text numberOfLines={1} className={account.needsSignIn ? "text-[13px] text-sm-warning" : "text-[13px] text-sm-text-muted"}>{note}</Text>
                </View>
                {busy ? <ActivityIndicator size="small" color={colors.smTextMuted} /> : active ? <Check size={20} strokeWidth={2.25} color={colors.smTextMuted} /> : null}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t(`Remove ${account.name}`, `${account.name} entfernen`)} onPress={onRemove}
                hitSlop={4} className="h-12 w-12 items-center justify-center active:opacity-60">
                <X size={18} color={colors.smTextSubtle} />
            </Pressable>
        </View>
    )
}

const styles = StyleSheet.create({
    // the image outline in pure white at 10% (dark theme), so the avatar's edge holds on the raised row
    avatar: { width: 36, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.1)" },
})

/** Settings › Account: the same way to the AniList accounts as the More panel's head */
export function AnilistAccountsLink() {
    const t = useTr()
    const user = useCurrentUser()
    const open = useSetAtom(anilistAccountsOpenAtom)
    const name = user && !user.isSimulated ? user.viewer?.name : undefined
    return <View className="overflow-hidden rounded-[16px]">
        <LinkRow label={t("AniList accounts", "AniList-Konten")} value={name ?? undefined}
            note={name ? t("Switch, add or sign out", "Wechseln, hinzufügen oder abmelden") : t("Sign in with AniList", "Mit AniList anmelden")}
            onPress={() => open(true)} />
    </View>
}
