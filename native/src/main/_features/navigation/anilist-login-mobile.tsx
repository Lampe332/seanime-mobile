import { useLogin } from "@/api/hooks/auth.hooks"
import { Sheet } from "@/components/ui/sheet/sheet"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { anilistLoginStep, extractAnilistToken, manualAnilistToken } from "@/main/_features/navigation/anilist-login-steps"
import { ANILIST_PIN_URL } from "@/lib/server/config"
import { sameAccount } from "@/lib/anilist/anilist-accounts"
import { fetchAnilistViewer, identityOf, otherAccountMaySignIn, rememberAnilistAccount } from "@/lib/anilist/anilist-accounts-app"
import { useCurrentUser } from "@/main/_hooks/use-server-status"
import { accentInput } from "@/lib/theme/tokens"
import { useThemeColors } from "@/lib/theme/appearance"
import * as Clipboard from "expo-clipboard"
import * as WebBrowser from "expo-web-browser"
import React from "react"
import { ActivityIndicator, AppState, Pressable, TextInput, View } from "react-native"
import Svg, { Path } from "react-native-svg"

const ANILIST_LOGO = "M6.361 2.943 0 21.056h4.942l1.077-3.133H11.4l1.052 3.133H22.9c.71 0 1.1-.392 1.1-1.101V17.53c0-.71-.39-1.101-1.1-1.101h-6.483V4.045c0-.71-.392-1.102-1.101-1.102h-2.422c-.71 0-1.101.392-1.101 1.102v1.064l-.758-2.166zm2.324 5.948 1.688 5.018H7.144z"
/** how long Connect waits for AniList to say whose code it is */
const VIEWER_WAIT_MS = 10_000

/*
 * Android: connect AniList on a bottom sheet (anilist-login-mobile.tsx/.css), with one main button per step
 * (anilist-login-steps.ts): "Log in with AniList" opens AniList's PIN page (ANILIST_PIN_URL, client 13985), which shows
 * the token on AniList's own page instead of redirecting, so it works without a deep link. When the user comes back to
 * the app, the sheet looks for the copied token on the clipboard and offers "Connect"; pasting by hand stays as a small
 * second way. The sheet logs in directly with the login mutation, the token never enters a URL or history; it steps aside
 * meanwhile and comes back with the code when the login failed.
 * `preview` (test and scratch only, intro-preview.ts): Connect closes the sheet without logging in.
 */
export function MobileAnilistLogin({ open, onOpenChange, preview }: { open: boolean, onOpenChange: (open: boolean) => void, preview?: boolean }) {
    const colors = useThemeColors()
    const t = useTr()
    const user = useCurrentUser()
    const active = identityOf(user && !user.isSimulated ? user.viewer : undefined)
    const [opened, setOpened] = React.useState(false)
    const [found, setFound] = React.useState<string | null>(null)
    const [manual, setManual] = React.useState(false)
    const [typed, setTyped] = React.useState("")
    const [pasteFailed, setPasteFailed] = React.useState(false)
    // Connect asks AniList whose code it is first; `checkRun` moves on when the sheet closes, so a late answer signs nobody in
    const [checking, setChecking] = React.useState(false)
    const checkRun = React.useRef(0)
    const { mutateAsync: login } = useLogin()
    const [signingIn, setSigningIn] = React.useState(false)
    const step = anilistLoginStep({ opened, token: found, manual })

    // every way of closing goes through here, so the next opening starts at the first step
    const setOpen = (next: boolean) => {
        if (!next) {
            checkRun.current += 1
            setChecking(false)
            setOpened(false)
            setFound(null)
            setManual(false)
            setTyped("")
            setPasteFailed(false)
        }
        onOpenChange(next)
    }

    const readClipboard = async () => {
        try {
            return (await Clipboard.getStringAsync()).trim()
        } catch {
            return ""
        }
    }

    // back from AniList: the window has focus again, so Android lets the app read the clipboard
    const lookForToken = React.useEffectEvent(async () => {
        const token = extractAnilistToken(await readClipboard())
        if (token) setFound(token)
    })
    React.useEffect(() => {
        if (!open || step !== "waiting") return
        const sub = AppState.addEventListener("focus", () => void lookForToken())
        return () => sub.remove()
    }, [open, step])

    const openAnilist = () => {
        setOpened(true)
        // a Custom Tab over the app (PopupWebViewSheet.kt was a sheet over the WebView); AniList keeps its own login
        void WebBrowser.openBrowserAsync(ANILIST_PIN_URL)
    }

    // "Paste code" while waiting: a token goes straight to Connect, anything else opens the field with a hint
    const pasteWaiting = async () => {
        const text = await readClipboard()
        const token = extractAnilistToken(text)
        if (token) return setFound(token)
        setTyped(text)
        setPasteFailed(!text)
        setManual(true)
    }

    const pasteIntoField = async () => {
        const text = await readClipboard()
        if (text) setTyped(text)
        setPasteFailed(!text)
    }

    const connect = async (token: string) => {
        if (!token || checking || signingIn) return
        // another account than the signed-in one: the active account's changes must be sent first (as for a switch)
        if (!preview && active) {
            const run = ++checkRun.current
            setChecking(true)
            try {
                // no answer in time counts as another account
                const next = await Promise.race([fetchAnilistViewer(token), new Promise<null>(resolve => setTimeout(() => resolve(null), VIEWER_WAIT_MS))])
                if (run !== checkRun.current) return
                if ((!next || !sameAccount(next, active)) && !await otherAccountMaySignIn(active, t)) return
                if (run !== checkRun.current) return
            } finally {
                if (run === checkRun.current) setChecking(false)
            }
        }
        if (preview) return setOpen(false)
        setSigningIn(true)
        try {
            const status = await login({ token })
            // saved for the account switch (anilist-accounts-sheet.tsx) once AniList took it
            void rememberAnilistAccount(status?.user?.viewer, token)
            setOpen(false)
        } catch {
            // the toast of useLogin says why; the sheet is back with the code, so Connect can be tapped again
        } finally {
            setSigningIn(false)
        }
    }

    const manualToken = manualAnilistToken(typed)
    const connectLabel = checking ? t("Checking…", "Wird geprüft …") : t("Connect", "Verbinden")
    const main = {
        start: { label: t("Sign in to AniList", "Bei AniList anmelden"), enabled: true },
        waiting: { label: t("Paste code", "Code einfügen"), enabled: true },
        found: { label: connectLabel, enabled: !checking },
        manual: { label: connectLabel, enabled: !!manualToken && !checking },
    }[step]
    const pressMain = () => {
        if (step === "start") return openAnilist()
        if (step === "waiting") return void pasteWaiting()
        void connect(step === "found" ? found ?? "" : manualToken)
    }

    return (
        <>
            <Sheet
                open={open && !signingIn}
                onOpenChange={setOpen}
                title={t("Connect AniList", "Mit AniList verbinden")}
                footer={
                    <View className="flex-1 gap-1">
                        <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ disabled: !main.enabled, busy: checking }}
                            disabled={!main.enabled}
                            onPress={pressMain}
                            className={cn("min-h-[52px] flex-row items-center justify-center gap-2.5 rounded-full",
                                !main.enabled ? "bg-sm-surface-control" : "bg-brand-500 active:bg-brand-600")}
                        >
                            {step === "start" && (
                                <Svg width={22} height={22} viewBox="0 0 24 24" fill={colors.onBrand}>
                                    <Path d={ANILIST_LOGO} />
                                </Svg>
                            )}
                            <Text className={cn("text-base font-semibold", !main.enabled ? "text-sm-text-subtle" : "text-white")}>
                                {main.label}
                            </Text>
                        </Pressable>
                        <View className="flex-row">
                            {step === "start" && (
                                <Pressable accessibilityRole="button" onPress={() => setManual(true)} className="min-h-12 flex-1 items-center justify-center active:opacity-70">
                                    <Text className="text-[15px] font-semibold text-sm-accent">{t("Paste a code instead", "Code selbst einfügen")}</Text>
                                </Pressable>
                            )}
                            <Pressable accessibilityRole="button" onPress={() => setOpen(false)} className="min-h-12 flex-1 items-center justify-center active:opacity-70">
                                <Text className="text-[15px] font-medium text-sm-text-muted">{t("Not now", "Nicht jetzt")}</Text>
                            </Pressable>
                        </View>
                    </View>
                }
            >
                {step === "start" && (
                    <Text className="text-base leading-6 text-sm-text-muted">
                        {t("Seanime Mobile keeps your list and progress in your AniList account.",
                            "Seanime Mobile speichert Liste und Fortschritt in deinem AniList-Konto.")}
                        {" "}
                        {t("You can also use the app without an account.", "Du kannst die App auch ohne Konto nutzen.")}
                    </Text>
                )}

                {step === "waiting" && (
                    <>
                        <Text accessibilityLiveRegion="polite" className="text-base leading-6 text-sm-text-muted">
                            {t("Sign in on AniList and allow access. Then copy the code it shows and come back here.",
                                "Melde dich auf AniList an und erlaube den Zugriff. Kopiere dann den angezeigten Code und komm hierher zurück.")}
                        </Text>
                        <SmallLink label={t("Open AniList again", "AniList erneut öffnen")} onPress={openAnilist} />
                    </>
                )}

                {step === "found" && (
                    <View accessibilityLiveRegion="polite" className="flex-row items-center gap-3 rounded-surface bg-sm-surface-raised p-4">
                        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={colors.smAccentStrong} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                            <Path d="M20 6 9 17l-5-5" />
                        </Svg>
                        <Text className="min-w-0 flex-1 text-base font-semibold leading-[22px]">
                            {t("Code found. Tap Connect to finish.", "Code gefunden. Tippe zum Abschluss auf Verbinden.")}
                        </Text>
                    </View>
                )}

                {step === "manual" && (
                    <View className="gap-2">
                        <TextInput {...accentInput}
                            accessibilityLabel={t("AniList code", "AniList-Code")}
                            value={typed}
                            onChangeText={value => {
                                setTyped(value)
                                setPasteFailed(false)
                            }}
                            placeholder={t("Code from AniList", "Code von AniList")}
                            placeholderTextColor={colors.smTextSubtle}
                            multiline
                            numberOfLines={3}
                            autoCapitalize="none"
                            autoCorrect={false}
                            spellCheck={false}
                            autoComplete="off"
                            importantForAutofill="no"
                            textAlignVertical="top"
                            className="min-h-[88px] w-full rounded-surface-sm bg-sm-surface-sunken p-3 font-sans text-sm leading-5 text-sm-text"
                        />
                        <SmallLink label={t("Paste", "Einfügen")} onPress={() => void pasteIntoField()} />
                        {pasteFailed && (
                            <Text accessibilityLiveRegion="polite" className="text-[13px] leading-[19px] text-sm-text-muted">
                                {t("Nothing to paste. Copy the code on AniList first.",
                                    "Nichts zum Einfügen da. Kopiere zuerst den Code auf AniList.")}
                            </Text>
                        )}
                    </View>
                )}
            </Sheet>
            {signingIn && <AuthenticatingOverlay />}
        </>
    )
}

/** The small second way under a step: accent text, 48dp tall to tap */
function SmallLink({ label, onPress }: { label: string, onPress: () => void }) {
    return (
        <Pressable accessibilityRole="button" onPress={onPress} className="min-h-12 justify-center self-start px-1 active:opacity-70">
            <Text className="text-[15px] font-semibold text-sm-accent">{label}</Text>
        </Pressable>
    )
}

/** The callback page's "Authenticating..." overlay while the server checks the token */
function AuthenticatingOverlay() {
    const colors = useThemeColors()
    const t = useTr()
    return (
        <View className="absolute inset-0 z-50 items-center justify-center gap-3 bg-background/95">
            <View className="h-10 w-10 items-center justify-center">
                <Svg width={36} height={36} viewBox="0 0 24 24" fill={colors.smAccentStrong}>
                    <Path d={ANILIST_LOGO} />
                </Svg>
            </View>
            <Text className="text-lg font-semibold">{t("Signing in…", "Wird angemeldet …")}</Text>
            <ActivityIndicator color={colors.smAccentStrong} />
        </View>
    )
}
