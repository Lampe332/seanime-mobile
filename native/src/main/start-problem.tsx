import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { LoadingOverlayWithLogo } from "@/components/shared/loading-overlay-with-logo"
import { Button } from "@/components/ui/button/button"
import { Card } from "@/components/ui/card/card"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { makeDiagnosticReport } from "@/lib/diagnostics/collect-diagnostics"
import { useQueryClient } from "@tanstack/react-query"
import * as Clipboard from "expo-clipboard"
import { Image } from "expo-image"
import React from "react"
import { ScrollView } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const STATUS_KEY = [API_ENDPOINTS.STATUS.GetStatus.key]

type Problem = "newer" | "full" | "other"

function problemOf(error: unknown): Problem {
    const response = (error as { response?: { data?: { error?: unknown } } } | null)?.response
    const text = `${response?.data?.error ?? ""} ${error instanceof Error ? error.message : ""}`
    if (/newer app/i.test(text)) return "newer"
    if (/ENOSPC|no space|(disk|database) (or disk )?is full/i.test(text)) return "full"
    return "other"
}

/**
 * The page until the core's status is there: the logo, and once every try to read it failed (the app's database cannot
 * be opened) a card that says so. It only watches the query of client-providers.tsx, so a normal start asks nothing more.
 */
export function StartScreen() {
    const client = useQueryClient()
    const [problem, setProblem] = React.useState<Problem | null>(null)

    React.useEffect(() => {
        // kept while it tries again: the card stays, its button shows the wait
        const look = () => {
            const state = client.getQueryState(STATUS_KEY)
            if (state?.status === "error") setProblem(problemOf(state.error))
        }
        look()
        return client.getQueryCache().subscribe(event => {
            if (event.type === "updated" && event.query.queryKey[0] === STATUS_KEY[0]) look()
        })
    }, [client])

    return problem ? <StartProblem problem={problem} /> : <LoadingOverlayWithLogo />
}

function StartProblem({ problem }: { problem: Problem }) {
    const t = useTr()
    const client = useQueryClient()
    const insets = useSafeAreaInsets()
    const [trying, setTrying] = React.useState(false)

    const tryAgain = async () => {
        setTrying(true)
        await client.refetchQueries({ queryKey: STATUS_KEY })
        setTrying(false)
    }

    const copyReport = async () => {
        try {
            await Clipboard.setStringAsync(await makeDiagnosticReport([]))
            toast.success(t("Diagnostic report copied", "Fehlerbericht kopiert"))
        }
        catch {
            toast.error(t("The diagnostic report could not be created.", "Der Fehlerbericht konnte nicht erstellt werden."))
        }
    }

    return (
        // scrolls: held sideways or with large text the card is taller than the screen
        <ScrollView className="flex-1 bg-background" contentContainerStyle={{
            flexGrow: 1, justifyContent: "center",
            paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingLeft: insets.left + 16, paddingRight: insets.right + 16,
        }}>
            <Card className="w-full max-w-[768px] items-center gap-4 self-center px-4 py-10">
                <Image source={require("../../assets/images/seanime-logo.png")} style={{ width: 96, height: 96 }} contentFit="contain" />
                <Text accessibilityRole="header" className="text-center text-xl font-bold">
                    {t("Seanime Mobile could not open its data.", "Seanime Mobile konnte seine Daten nicht öffnen.")}
                </Text>
                <Text className="text-center text-muted">
                    {problem === "newer"
                        ? t(
                            "The data was saved by a newer version of the app. Install the latest version.",
                            "Die Daten stammen von einer neueren Version der App. Installiere die neueste Version.",
                        )
                        : problem === "full"
                            ? t(
                                "There is not enough free space on the device. Free up some space, then try again.",
                                "Auf dem Gerät ist zu wenig Speicher frei. Schaffe etwas Platz und versuch es noch einmal.",
                            )
                            : t(
                                "Try again. If it keeps happening, restart the app and send us the diagnostic report.",
                                "Versuch es noch einmal. Wenn es dabei bleibt, starte die App neu und schick uns den Fehlerbericht.",
                            )}
                </Text>
                <Button size="lg" loading={trying} onPress={() => void tryAgain()}>{t("Try again", "Erneut versuchen")}</Button>
                <Button size="lg" intent="secondary" onPress={() => void copyReport()}>
                    {t("Copy diagnostic report", "Fehlerbericht kopieren")}
                </Button>
            </Card>
        </ScrollView>
    )
}
