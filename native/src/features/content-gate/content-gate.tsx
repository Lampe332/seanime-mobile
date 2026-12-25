import { useThemeColors } from "@/lib/theme/appearance"
import { PhoneScreen } from "@/components/shared/phone-screen"
import { Button } from "@/components/ui/button/button"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useRouter } from "@/lib/nav/navigation"
import { MobileIcon } from "@/lib/mobile-icons/mobile-icons"
import { MENU_ENTRIES } from "@/lib/nav/nav-items"
import { isLoginModalOpenAtom } from "@/state/server-status.atoms"
import { isContentGateAllowedPath } from "@/features/content-gate/logic/content-gate-paths"
import { useServerStatus } from "@/state/use-server-status"
import { useSetAtom } from "jotai"
import React from "react"
import { View } from "react-native"
import Svg, { Path } from "react-native-svg"

/** Hides all anime/manga until the user added an AniList token or installed an extension (Android, see backend contentgate). */
export function ContentGate({ pathname, children }: { pathname: string, children: React.ReactNode }) {
    const serverStatus = useServerStatus()

    if (!serverStatus?.contentLocked || isContentGateAllowedPath(pathname)) return <>{children}</>

    return <ContentGateScreen />
}

function LogInIcon({ color }: { color: string }) {
    // react-icons FiLogIn
    return (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
            <Path d="m10 17 5-5-5-5" />
            <Path d="M15 12H3" />
        </Svg>
    )
}

const EXTENSIONS_READY = MENU_ENTRIES.some(e => e.id === "extensions" && e.ready)

function ContentGateScreen() {
    const colors = useThemeColors()
    const t = useTr()
    const router = useRouter()
    const setLoginModal = useSetAtom(isLoginModalOpenAtom)

    return (
        <PhoneScreen className="pt-12">
            <View accessibilityRole="summary" className="w-full max-w-[448px] gap-6 self-center">
                <Text accessibilityRole="header" className="text-center text-2xl font-bold">{t("No content yet", "Noch keine Inhalte")}</Text>
                <Text className="text-center text-base leading-6 text-muted">
                    {t(
                        "This app comes without anime or manga. Sign in to AniList or install an extension to get started.",
                        "Die App enthält selbst keine Anime oder Manga. Melde dich bei AniList an oder installiere eine Erweiterung, um loszulegen.",
                    )}
                </Text>
                <View className="gap-3">
                    <Button
                        leftIcon={<LogInIcon color={colors.onBrand} />}
                        onPress={() => setLoginModal(true)}
                    >
                        {t("Sign in to AniList", "Bei AniList anmelden")}
                    </Button>
                    {/* only once the Extensions screen exists, so the button never leads to an empty page */}
                    {EXTENSIONS_READY && <Button
                        intent="secondary"
                        leftIcon={<MobileIcon name="extensions" size={18} color={colors.smText} />}
                        onPress={() => router.push("/extensions")}
                    >
                        {t("Install extension", "Erweiterung installieren")}
                    </Button>}
                </View>
            </View>
        </PhoneScreen>
    )
}
