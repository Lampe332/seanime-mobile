import { useThemeColors } from "@/lib/theme/appearance"
import type { Manga_MangaSourceRefreshJob } from "@/api/generated/types"
import { useStartMangaSourceRefresh, useStopMangaSourceRefresh } from "@/api/hooks/manga.hooks"
import { Button } from "@/components/ui/button/button"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { plural, type Translate, useTr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { useHandleMangaProviderExtensions } from "@/main/manga/_lib/handle-manga-providers"
import { __manga_preferencesHydratedAtom } from "@/main/manga/_lib/handle-manga-selected-provider"
import { useAtomValue } from "jotai"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import React from "react"
import { Pressable, View } from "react-native"

/*
 * "Refresh manga sources" (manga-source-refresh-modal.tsx, phone sheet of the manga library and Home's "Continue
 * reading" ⋮): start it; while it runs the progress (it goes on in the background when closed); when done
 * the counts, the issues and the next steps (alternatives, retry failed, run again, done).
 */

export function MangaSourceRefreshSheet({ open, onOpenChange, job }: { open: boolean, onOpenChange: (open: boolean) => void, job: Manga_MangaSourceRefreshJob | null | undefined }) {
    const colors = useThemeColors()
    const t = useTr()
    const router = useRouter()
    const hydrated = useAtomValue(__manga_preferencesHydratedAtom)
    const { providerExtensions: providers, providerOptions } = useHandleMangaProviderExtensions()
    const sourceName = (id: string) => providerOptions.find(option => option.value === id)?.label ?? id
    const { mutate: startRefresh, isPending: isStarting } = useStartMangaSourceRefresh()
    const { mutate: stopRefresh, isPending: isStopping } = useStopMangaSourceRefresh()
    const [issuesOpen, setIssuesOpen] = React.useState(false)

    const terminal = job?.status === "completed" || job?.status === "cancelled" || job?.status === "failed"
    const running = job?.status === "running" || job?.status === "stopping"
    const providerCount = providers?.length ?? 0
    const loading = !hydrated || !providers
    const startDisabled = loading || isStarting || providerCount === 0
    const progress = job?.total ? Math.min(100, Math.round(job.current / job.total * 100)) : 0
    const failedMediaIds = [...new Set(job?.result.issues?.filter(issue => issue.kind === "provider_error").map(issue => issue.mediaId) ?? [])]
    const affectedMediaIds = [...new Set(job?.result.issues?.map(issue => issue.mediaId) ?? [])]
    // without the server only "refresh_selected" is there (phase 7f): finding other sources is left out
    const canFindAlternatives = false

    const dismissJob = (runAgain: boolean) => stopRefresh(undefined, {
        onSuccess: () => {
            if (!runAgain) onOpenChange(false)
        },
    })
    const retryFailed = () => {
        if (!job || !failedMediaIds.length) return
        stopRefresh(undefined, { onSuccess: () => startRefresh({ mode: job.mode, mediaIds: failedMediaIds }) })
    }
    const findAlternatives = () => {
        if (!affectedMediaIds.length) return
        stopRefresh(undefined, { onSuccess: () => startRefresh({ mode: "reevaluate_all", mediaIds: affectedMediaIds }) })
    }

    const footer = running ? <>
        <Button intent="secondary" wrapperClassName="flex-1" onPress={() => onOpenChange(false)}>{t("Close", "Schließen")}</Button>
        <Button intent="danger" wrapperClassName="flex-1" loading={job?.status === "stopping" || isStopping} onPress={() => stopRefresh()}>
            {job?.status === "stopping" ? t("Stopping…", "Wird gestoppt …") : t("Stop refresh", "Aktualisierung stoppen")}
        </Button>
    </> : terminal ? <View className="flex-1 gap-2">
        {(canFindAlternatives || !!failedMediaIds.length) && <View className="flex-row gap-2">
            {canFindAlternatives && <Button intent="secondary" wrapperClassName="flex-1" loading={isStarting || isStopping} onPress={findAlternatives}>{t("Find alternatives", "Alternativen suchen")}</Button>}
            {!!failedMediaIds.length && <Button intent="secondary" wrapperClassName="flex-1" loading={isStarting || isStopping} onPress={retryFailed}>{t("Try failed ones again", "Fehlgeschlagene erneut versuchen")}</Button>}
        </View>}
        <View className="flex-row gap-2">
            <Button intent="secondary" wrapperClassName="flex-1" loading={isStopping} onPress={() => dismissJob(true)}>{t("Run again", "Erneut ausführen")}</Button>
            <Button wrapperClassName="flex-1" loading={isStopping} onPress={() => dismissJob(false)}>{t("Done", "Fertig")}</Button>
        </View>
    </View> : <>
        <Button intent="secondary" wrapperClassName="flex-1" onPress={() => onOpenChange(false)}>{t("Cancel", "Abbrechen")}</Button>
        <Button wrapperClassName="flex-[2]" loading={isStarting} disabled={startDisabled} onPress={() => startRefresh({ mode: "refresh_selected" })}>{t("Start refresh", "Aktualisieren")}</Button>
    </>

    return <Sheet title={t("Refresh manga sources", "Manga-Quellen aktualisieren")} open={open} onOpenChange={onOpenChange} footer={footer}>
        {running && job ? <View className="gap-3" accessibilityLiveRegion="polite">
            <View className="flex-row items-center justify-between gap-4">
                <Text className="min-w-0 flex-1 text-[15px] font-medium">{job.status === "stopping"
                    ? t("Stopping after the current step", "Stoppt nach dem aktuellen Schritt")
                    : job.stage === "refreshing" ? t("Refreshing selected sources", "Gewählte Quellen werden aktualisiert")
                        : t("Searching installed sources", "Installierte Quellen werden durchsucht")}</Text>
                <Muted style={{ fontVariant: ["tabular-nums"] }}>{t(`${job.current} of ${job.total}`, `${job.current} von ${job.total}`)}</Muted>
            </View>
            <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: progress }} className="h-1.5 overflow-hidden rounded-full bg-sm-line-strong">
                <View style={{ width: `${progress}%` }} className="h-full bg-sm-accent-strong" />
            </View>
            <Muted>{t("You can close this window. The refresh continues in the background.", "Du kannst das Fenster schließen. Die Aktualisierung läuft im Hintergrund weiter.")}</Muted>
        </View> : terminal && job ? <View className="gap-4">
            <View accessibilityLiveRegion={job.status === "failed" ? "assertive" : "polite"} className="gap-1">
                <Text className="text-[15px] font-semibold">{job.status === "completed" ? t("Source refresh complete", "Quellen aktualisiert")
                    : job.status === "cancelled" ? t("Source refresh stopped", "Aktualisierung gestoppt") : t("Source refresh failed", "Aktualisierung fehlgeschlagen")}</Text>
                <Muted>{refreshSummary(job, t)}</Muted>
            </View>
            {!!job.error && <Text className="rounded-surface bg-sm-surface-raised px-4 py-3 text-sm text-sm-danger">{job.error}</Text>}
            {!!job.result.issues?.length && <View className="gap-2">
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: issuesOpen }} onPress={() => setIssuesOpen(v => !v)}
                    className="min-h-12 flex-row items-center justify-between rounded-full bg-sm-surface-raised px-4 active:bg-sm-surface-control">
                    <Text className="text-[15px] font-medium">{t("Review issues", "Probleme ansehen")} ({job.result.issues.length})</Text>
                    {issuesOpen ? <ChevronDown size={18} color={colors.smTextMuted} /> : <ChevronRight size={18} color={colors.smTextMuted} />}
                </Pressable>
                {issuesOpen && job.result.issues.map(issue => <Pressable key={`${issue.mediaId}-${issue.kind}`} accessibilityRole="link"
                    onPress={() => { onOpenChange(false); router.push(`/manga/entry?id=${issue.mediaId}`) }} className="gap-0.5 rounded-surface-sm px-1 py-2 active:bg-sm-surface-control">
                    <Text className="text-sm font-semibold text-sm-accent">{issue.title}</Text>
                    <Muted>{issue.kind === "not_found"
                        ? job.mode === "refresh_selected" ? t("The saved source returned no chapters.", "Die gespeicherte Quelle hat keine Kapitel geliefert.") : t("No matching source was found.", "Keine passende Quelle gefunden.")
                        : t("At least one source failed.", "Mindestens eine Quelle hat nicht funktioniert.")}{issue.providers?.length ? ` ${issue.providers.map(sourceName).join(", ")}` : ""}</Muted>
                </Pressable>)}
            </View>}
        </View> : <View className="gap-4">
            <Muted>{plural(t, providerCount, ["1 installed source", "{0} installed sources"], ["1 installierte Quelle", "{0} installierte Quellen"])} · {t("Only manga you are reading or rereading", "Nur Manga, die du liest oder erneut liest")}</Muted>
            <Text className="text-[15px]">{t("Check manga with a saved source for new chapters.", "Manga mit gespeicherter Quelle auf neue Kapitel prüfen.")}</Text>
            {loading ? <Notice text={t("Loading…", "Wird geladen …")} />
                : providerCount === 0 && <Notice text={t("Install a manga source first.", "Installiere zuerst eine Manga-Quelle.")} />}
        </View>}
    </Sheet>
}

function Notice({ text }: { text: string }) {
    return <Text className="rounded-surface bg-sm-surface-raised px-4 py-3 text-sm leading-[20px] text-sm-text-muted">{text}</Text>
}

function refreshSummary(job: Manga_MangaSourceRefreshJob, t: Translate) {
    const parts = [
        t(`${job.result.refreshed} refreshed`, `${job.result.refreshed} aktualisiert`),
        t(`${job.result.found} found`, `${job.result.found} gefunden`),
        t(`${job.result.replaced} changed`, `${job.result.replaced} gewechselt`),
    ]
    if (job.result.notFound > 0) parts.push(t(`${job.result.notFound} not found`, `${job.result.notFound} nicht gefunden`))
    if (job.result.failed > 0) parts.push(t(`${job.result.failed} failed`, `${job.result.failed} fehlgeschlagen`))
    return `${parts.join(", ")}.`
}
