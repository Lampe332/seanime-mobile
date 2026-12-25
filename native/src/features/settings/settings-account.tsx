// geschrieben nach: Plan „Account + Sync“ (Abschnitt 2 Nutzer-Erlebnis, 6.1–6.9, 8 UI-Liste) und settings-kit.tsx / backup-group.tsx (Zeilen, Sheets, Felder)

import { TextAction } from "@/components/shared/phone-kit"
import { Muted, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { accountAtom, lastSyncAtom, syncNow } from "@/lib/account/account-app"
import { accountPhase } from "@/lib/account/account-view"
import { accountLoadFailedAtom, retryAccountLoad } from "@/features/account/logic/account-service"
import { type Translate } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { LinkRow, SettingsGroup } from "@/features/settings/settings-kit"
import { AnilistAccountsLink } from "@/features/anilist/anilist-accounts-sheet"
import { ListImportGroup } from "@/features/settings/list-import-group"
import { useHasProfilePicture, useProfileAvatar } from "@/lib/account/profile-picture"
import { pickProfilePicture, removeProfilePicture } from "@/lib/account/profile-picture-photo"
import { useCurrentUser } from "@/state/use-server-status"
import { SignedOut } from "@/features/settings/account-sign-in"
import { ApproveOnPhone } from "@/features/settings/account-approve"
import { Overview } from "@/features/settings/account-overview"
import { Image } from "expo-image"
import { useAtomValue } from "jotai"
import UserRound from "lucide-react-native/icons/user-round"
import React from "react"
import { Pressable, View } from "react-native"


export function SettingsAccountSection({ t }: { t: Translate }) {
    const account = useAtomValue(accountAtom)
    const lastSync = useAtomValue(lastSyncAtom)
    const loadFailed = useAtomValue(accountLoadFailedAtom)
    const phase = accountPhase({ loaded: account.loaded, signedIn: account.signedIn, hasKey: account.hasKey, lastResult: lastSync })
    // the own picture needs no account: without one it stays on this device (profile-picture.ts)
    return <View className="gap-6">
        <SettingsGroup title={t("Profile", "Profil")} notice={<View className="pb-2"><ProfilePicture t={t} /></View>}>
            <AnilistAccountsLink />
        </SettingsGroup>
        <ListImportGroup t={t} />
        {phase === "loading" && loadFailed ? <LoadFailed t={t} />
            : phase === "loading" ? <Muted className="px-1 text-[15px]">{t("Loading…", "Wird geladen …")}</Muted>
                : phase === "signed-out" ? <SignedOut t={t} />
                    : phase === "needs-key" ? <ApproveOnPhone t={t} />
                        : <Overview t={t} />}
    </View>
}

/** The own profile picture: shown in the More panel's head instead of AniList's; nothing is sent to AniList */
function ProfilePicture({ t }: { t: Translate }) {
    const colors = useThemeColors()
    const user = useCurrentUser()
    const viewer = user && !user.isSimulated ? user.viewer : undefined
    const avatar = useProfileAvatar(viewer?.avatar?.large || viewer?.avatar?.medium || null)
    const own = useHasProfilePicture()
    // signed in, the choice also goes to the account's other devices (profile-picture-sync.ts)
    const signedIn = useAtomValue(accountAtom).signedIn
    const [busy, setBusy] = React.useState(false)

    async function choose(step: () => Promise<boolean>) {
        setBusy(true)
        try {
            // the other devices get it with the sync that follows; a failed sync is shown by the account page itself
            if (await step() && signedIn) void syncNow().catch(() => undefined)
        }
        catch {
            toast.error(t("Couldn't use this photo. Try another one.", "Dieses Foto ließ sich nicht verwenden. Versuch ein anderes."))
        }
        finally {
            setBusy(false)
        }
    }

    const change = () => choose(() => pickProfilePicture(signedIn))
    const remove = () => choose(async () => {
        await removeProfilePicture(signedIn)
        return true
    })

    return <View className="flex-row items-center gap-4 px-1">
        {/* the same action as "Change picture" below, so screen readers skip it */}
        <Pressable onPress={() => void change()} disabled={busy} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
            className="rounded-full active:opacity-80">
            {avatar
                ? <Image source={avatar} accessibilityIgnoresInvertColors style={{ width: 80, height: 80, borderRadius: 40 }} contentFit="cover" />
                : (
                    <View className="h-20 w-20 items-center justify-center rounded-full bg-sm-surface-raised">
                        <UserRound size={36} color={colors.smTextSubtle} />
                    </View>
                )}
        </Pressable>
        <View className="min-w-0 flex-1 gap-1">
            <Text className="text-[17px] font-semibold text-sm-text">{t("Profile picture", "Profilbild")}</Text>
            <Muted className="text-[13px] leading-[18px]">
                {signedIn
                    ? t("Shown in the menu on all your devices. Your AniList picture stays as it is.", "Erscheint im Menü auf allen deinen Geräten. Dein AniList-Bild bleibt, wie es ist.")
                    : t("Shown in the menu on this device. Your AniList picture stays as it is.", "Erscheint im Menü auf diesem Gerät. Dein AniList-Bild bleibt, wie es ist.")}
            </Muted>
            <View className="-ml-2 flex-row flex-wrap">
                <TextAction label={t("Change picture", "Bild ändern")} disabled={busy} onPress={() => void change()} />
                {own && <TextAction label={t("Remove picture", "Bild entfernen")} disabled={busy} onPress={() => void remove()} />}
            </View>
        </View>
    </View>
}

/** The secured storage could not be read at start; without this the screen said "Loading…" for good */
function LoadFailed({ t }: { t: Translate }) {
    const [busy, setBusy] = React.useState(false)
    return <SettingsGroup title={t("Couldn't load your account", "Konto konnte nicht geladen werden")}
        note={t("This device's secure storage didn't answer. Your data on this device is fine.", "Der sichere Speicher dieses Geräts hat nicht geantwortet. Deine Daten auf diesem Gerät sind in Ordnung.")}>
        <LinkRow label={busy ? t("Loading…", "Wird geladen …") : t("Try again", "Erneut versuchen")} tone="accent" disabled={busy} chevron={false}
            note={t("Reads this device's secure storage once more.", "Liest den sicheren Speicher dieses Geräts noch einmal.")}
            onPress={() => {
                setBusy(true)
                void retryAccountLoad().finally(() => setBusy(false))
            }} />
    </SettingsGroup>
}
