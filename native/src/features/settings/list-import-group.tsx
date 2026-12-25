// geschrieben nach: Auftrag Listen-Import (Einstellungen › Konto), backup-group.tsx (Zeile + Blatt), lib/files/file-transfer.ts (Dateiwahl) und core/list-import/; kein Server-Quelltext

import { buildSeaQuery } from "@/api/client/requests"
import { coreApplyImport, coreBuildImportPlan } from "@/api/client/core-switch"
import { coreErrorText } from "@/api/client/core-error-text"
import { API_ENDPOINTS } from "@/api/endpoints"
import { useMalStatus } from "@/api/hooks/mal.hooks"
import { Button } from "@/components/ui/button/button"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Switch } from "@/components/ui/switch/switch"
import { Tabs } from "@/components/ui/tabs/tabs"
import { Muted, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import type { ListKind } from "@/core/anilist/store"
import type { ApplyResult } from "@/core/list-import/apply"
import { entriesToApply } from "@/core/list-import/apply"
import { type ImportPlan, LIST_NOT_READ, type PlanEntry } from "@/core/list-import/plan"
import { ListImportError, readMalExport } from "@/core/list-import/read"
import { plural, type Translate, useTr } from "@/lib/language/app-language"
import { pickFiles } from "@/lib/files/file-transfer"
import { copyToClipboard } from "@/lib/helpers/browser"
import { useThemeColors } from "@/lib/theme/appearance"
import { useCurrentUser } from "@/state/use-server-status"
import { LinkRow, SettingsGroup } from "@/features/settings/settings-kit"
import { type ImportStage, afterTabChange } from "@/features/settings/logic/list-import-stage"
import { changeText, importResultText, notFoundList, planCounts, skippedText } from "@/features/settings/logic/list-import-text"
import { useQueryClient } from "@tanstack/react-query"
import { File } from "expo-file-system"
import { gunzipSync } from "fflate"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import React from "react"
import { Pressable, View } from "react-native"

/*
 * Import list (Settings › Account): a list exported as MAL XML (MyAnimeList, Shikimori, Kitsu, Anime-Planet, SIMKL) goes
 * onto the active account's list. Choose anime or manga, pick the file, look at the preview (nothing is written yet),
 * then import with a progress bar that can be stopped. Uncertain matches go along only when switched on one by one.
 */

type Stage = ImportStage
type GroupKey = "matched" | "uncertain" | "notFound" | "unchanged"

/** Rendering thousands of rows at once would stall the sheet: a group shows so many, and as many again per "Show more" */
const SHOWN_PER_GROUP = 200

const COLLECTION_QUERY: Record<ListKind, { key: string, endpoint: string, method: "GET" | "POST" }> = {
    ANIME: { key: API_ENDPOINTS.ANILIST.GetAnimeCollection.key, endpoint: API_ENDPOINTS.ANILIST.GetAnimeCollection.endpoint, method: API_ENDPOINTS.ANILIST.GetAnimeCollection.methods[0] },
    MANGA: { key: API_ENDPOINTS.MANGA.GetMangaCollection.key, endpoint: API_ENDPOINTS.MANGA.GetMangaCollection.endpoint, method: API_ENDPOINTS.MANGA.GetMangaCollection.methods[0] },
}

/** "Lampe332 (AniList)", "name (MyAnimeList)" or "this device" */
function useImportTarget(t: Translate): string {
    const user = useCurrentUser()
    const { data: mal } = useMalStatus()
    if (!user || user.isSimulated) return t("this device", "dieses Gerät")
    if (mal?.listService === "mal" && mal.connected) return `${mal.username || "MyAnimeList"} (MyAnimeList)`
    return `${user.viewer?.name || "AniList"} (AniList)`
}

function errorText(t: Translate, error: unknown): string {
    const message = error instanceof Error ? error.message : ""
    if (error instanceof ListImportError) return coreErrorText(message)
    return t("The file could not be read.", "Die Datei konnte nicht gelesen werden.")
}

export function ListImportGroup({ t }: { t: Translate }) {
    const [open, setOpen] = React.useState(false)
    return <SettingsGroup title={t("Lists", "Listen")}>
        <LinkRow label={t("Import list (MAL XML)", "Liste importieren (MAL-XML)")}
            note={t("From MyAnimeList, Shikimori, Kitsu, Anime-Planet or SIMKL.", "Von MyAnimeList, Shikimori, Kitsu, Anime-Planet oder SIMKL.")}
            onPress={() => setOpen(true)} />
        <ListImportSheet t={t} open={open} onOpenChange={setOpen} />
    </SettingsGroup>
}

function ListImportSheet({ t, open, onOpenChange }: { t: Translate, open: boolean, onOpenChange: (open: boolean) => void }) {
    const queryClient = useQueryClient()
    const target = useImportTarget(t)
    const [kind, setKind] = React.useState<ListKind>("ANIME")
    const [stage, setStage] = React.useState<Stage>("choose")
    const [fileName, setFileName] = React.useState("")
    const [items, setItems] = React.useState<Parameters<typeof coreBuildImportPlan>[1]>([])
    const [skipped, setSkipped] = React.useState(0)
    const [plan, setPlan] = React.useState<ImportPlan | null>(null)
    const [accepted, setAccepted] = React.useState<number[]>([])
    const [progress, setProgress] = React.useState({ done: 0, total: 0 })
    const [result, setResult] = React.useState<ApplyResult | null>(null)
    /** the import itself failed after so many titles (importResultText) */
    const [failedAfter, setFailedAfter] = React.useState<number>()
    const abort = React.useRef<AbortController | null>(null)
    /** Counts the readings: one that answers after the sheet was closed or reset belongs to nothing any more */
    const reading = React.useRef(0)

    function reset() {
        reading.current += 1
        setStage("choose")
        setFileName("")
        setItems([])
        setSkipped(0)
        setPlan(null)
        setAccepted([])
        setResult(null)
        setFailedAfter(undefined)
    }

    function close(next: boolean) {
        if (next) return onOpenChange(true)
        if (stage === "importing") return // the import runs to its end or a stop first
        onOpenChange(false)
        reset()
    }

    /** Plans the file's titles; an account list never read here is loaded once, then planned again */
    async function planFile(list: ListKind, fileItems: typeof items, loadFirst: boolean) {
        const run = ++reading.current
        setStage("reading")
        try {
            if (loadFirst) {
                const query = COLLECTION_QUERY[list]
                await queryClient.fetchQuery({ queryKey: [query.key], queryFn: () => buildSeaQuery({ endpoint: query.endpoint, method: query.method }), staleTime: 0 })
                if (run !== reading.current) return
            }
            const next = await coreBuildImportPlan(list, fileItems)
            if (run !== reading.current) return
            setPlan(next)
            setAccepted([])
            setStage("preview")
        }
        catch (error) {
            if (run !== reading.current) return
            if (error instanceof ListImportError && error.message === LIST_NOT_READ) {
                if (!loadFirst) return void planFile(list, fileItems, true)
                return void setStage("list-not-read")
            }
            setStage("choose")
            toast.error(error instanceof ListImportError ? coreErrorText(error.message)
                : t("Your list could not be loaded. Check the connection and try again.", "Deine Liste konnte nicht geladen werden. Prüf die Verbindung und versuch es noch einmal."))
        }
    }

    async function choose() {
        const run = ++reading.current
        try {
            const [picked] = await pickFiles({ type: ["text/xml", "application/xml", "application/gzip", "application/x-gzip", "application/octet-stream", "text/plain"] })
            if (!picked || run !== reading.current) return
            setStage("reading")
            const bytes = await new File(picked.uri).bytes()
            if (run !== reading.current) return
            const read = readMalExport(bytes, kind, gunzipSync)
            setFileName(picked.name)
            setItems(read.items)
            setSkipped(read.skipped)
            await planFile(kind, read.items, false)
        }
        catch (error) {
            if (run !== reading.current) return
            setStage("choose")
            toast.error(errorText(t, error))
        }
    }

    async function start() {
        if (!plan) return
        const controller = new AbortController()
        abort.current = controller
        setProgress({ done: 0, total: entriesToApply(plan, accepted).length })
        setStage("importing")
        let tried = 0
        try {
            const done = await coreApplyImport(plan, { acceptUncertain: accepted, signal: controller.signal, onProgress: ({ done, total }) => {
                tried = done
                setProgress({ done, total })
            } })
            setResult(done)
        }
        catch {
            setResult({ applied: 0, waiting: 0, failed: [], aborted: true })
            setFailedAfter(tried)
        }
        finally {
            abort.current = null
            setStage("done")
            void queryClient.invalidateQueries({ queryKey: [COLLECTION_QUERY[plan.kind].key] })
        }
    }

    const writes = plan ? entriesToApply(plan, accepted).length : 0
    const footer = stage === "preview" ? <Button intent="primary" wrapperClassName="flex-1" disabled={writes === 0} onPress={() => void start()}>
        {t(`Import into ${target}`, `In ${target} importieren`)}
    </Button>
        : stage === "importing" ? <Button intent="secondary" wrapperClassName="flex-1" onPress={() => abort.current?.abort()}>{t("Stop", "Abbrechen")}</Button>
            : stage === "done" ? <Button intent="secondary" wrapperClassName="flex-1" onPress={() => close(false)}>{t("Done", "Fertig")}</Button>
                : undefined

    return <Sheet title={t("Import list", "Liste importieren")} open={open} onOpenChange={close} footer={footer}>
        <View className="gap-4">
            {(stage === "choose" || stage === "reading" || stage === "list-not-read") && <>
                <Text className="text-[15px] leading-[23px] text-sm-text-muted">
                    {t("Export your list as MAL XML on MyAnimeList, Shikimori, Kitsu, Anime-Planet or SIMKL. AniLabX: sync with Shikimori first, then export there (Settings > Lists > XML).",
                        "Exportiere deine Liste als MAL-XML bei MyAnimeList, Shikimori, Kitsu, Anime-Planet oder SIMKL. AniLabX: erst mit Shikimori synchronisieren, dann dort exportieren (Einstellungen > Listen > XML).")}
                </Text>
                <Tabs value={kind} onValueChange={value => {
                    const next = afterTabChange(stage)
                    if (!next) return
                    if (next.dropFile) reset()
                    setKind(value as ListKind)
                }}
                    items={[{ value: "ANIME", label: t("Anime", "Anime") }, { value: "MANGA", label: t("Manga", "Manga") }]} />
                {stage === "list-not-read"
                    ? <View className="gap-3">
                        <Text className="text-[15px] leading-[23px]">
                            {t("Your list could not be loaded on this device yet, so the file cannot be compared with it.", "Deine Liste konnte auf diesem Gerät noch nicht geladen werden, deshalb lässt sich die Datei nicht mit ihr vergleichen.")}
                        </Text>
                        <Button intent="primary" onPress={() => void planFile(kind, items, true)}>{t("Load list and try again", "Liste laden und erneut versuchen")}</Button>
                    </View>
                    : <Button intent="secondary" loading={stage === "reading"} onPress={() => void choose()}>
                        {stage === "reading" ? t("Reading…", "Wird gelesen …") : t("Choose file (.xml or .xml.gz)", "Datei wählen (.xml oder .xml.gz)")}
                    </Button>}
                <Muted className="text-[13px] leading-[19px]">{t("Read volumes are not imported.", "Gelesene Bände werden nicht importiert.")}</Muted>
            </>}

            {stage === "preview" && plan && <Preview t={t} plan={plan} skipped={skipped} fileName={fileName} accepted={accepted} setAccepted={setAccepted} onOther={reset} />}

            {stage === "importing" && <View className="gap-2">
                <View className="flex-row justify-between">
                    <Text className="text-[15px] font-semibold">{t(`Importing into ${target}`, `Import in ${target}`)}</Text>
                    <Muted style={{ fontVariant: ["tabular-nums"] }}>{t(`${progress.done} of ${progress.total}`, `${progress.done} von ${progress.total}`)}</Muted>
                </View>
                <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: progress.total, now: progress.done }} className="h-1.5 overflow-hidden rounded-full bg-sm-line-strong">
                    <View style={{ width: `${progress.total ? Math.round(progress.done / progress.total * 100) : 0}%` }} className="h-full bg-sm-accent-strong" />
                </View>
                <Muted>{t("If you stop, titles already imported stay in your list.", "Wenn du abbrichst, bleiben schon importierte Titel in deiner Liste.")}</Muted>
            </View>}

            {stage === "done" && result && plan && <Summary t={t} plan={plan} result={result} failedAfter={failedAfter} />}
        </View>
    </Sheet>
}

function Preview({ t, plan, skipped, fileName, accepted, setAccepted, onOther }: {
    t: Translate, plan: ImportPlan, skipped: number, fileName: string, accepted: number[], setAccepted: (ids: number[]) => void, onOther: () => void
}) {
    const [expanded, setExpanded] = React.useState<GroupKey[]>([])
    const toggle = (key: GroupKey) => setExpanded(expanded.includes(key) ? expanded.filter(k => k !== key) : [...expanded, key])
    const entryRows = (entries: PlanEntry[], limit: number, isNew: (entry: PlanEntry) => boolean) => entries.slice(0, limit).map(entry =>
        <EntryRow key={entry.malId} title={entry.anilistTitle || entry.title} line={changeText(t, plan.kind, entry.changes, isNew(entry))} />)

    return <View className="gap-3">
        <View className="gap-1">
            <Text className="text-[15px] font-semibold" numberOfLines={1}>{fileName}</Text>
            <Muted className="text-[13px] leading-[19px]" style={{ fontVariant: ["tabular-nums"] }}>{planCounts(t, plan)}</Muted>
            {skipped > 0 && <Muted className="text-[13px] leading-[19px]">{skippedText(t, skipped)}</Muted>}
        </View>
        <Group label={t("New or updated", "Neu oder geändert")} count={plan.matched.length} open={expanded.includes("matched")} onToggle={() => toggle("matched")}>
            {limit => entryRows(plan.matched, limit, entry => entry.before === null)}
        </Group>
        <Group label={t("Unsure", "Unsicher")} count={plan.uncertain.length} open={expanded.includes("uncertain")} onToggle={() => toggle("uncertain")}
            note={t("The title in the file differs from the one found. Switch on the ones that are right.", "Der Titel in der Datei weicht vom gefundenen ab. Schalte die richtigen ein.")}>
            {limit => plan.uncertain.slice(0, limit).map(entry => {
                const on = accepted.includes(entry.malId)
                return <View key={entry.malId} className="flex-row items-center gap-3 py-2">
                    <View className="min-w-0 flex-1 gap-0.5">
                        <Text className="text-[15px]" numberOfLines={2}>{entry.anilistTitle || entry.title}</Text>
                        <Muted className="text-[13px] leading-[18px]" numberOfLines={1}>{t(`In the file: ${entry.title}`, `In der Datei: ${entry.title}`)}</Muted>
                        <Muted className="text-[13px] leading-[18px]">{changeText(t, plan.kind, entry.changes, entry.before === null)}</Muted>
                    </View>
                    <Switch checked={on} accessibilityLabel={entry.anilistTitle || entry.title}
                        onCheckedChange={next => setAccepted(next ? [...accepted, entry.malId] : accepted.filter(id => id !== entry.malId))} />
                </View>
            })}
        </Group>
        <Group label={t("Not found", "Nicht gefunden")} count={plan.notFound.length} open={expanded.includes("notFound")} onToggle={() => toggle("notFound")}>
            {limit => plan.notFound.slice(0, limit).map(entry => <EntryRow key={entry.malId} title={entry.title || "?"} line={`MAL ${entry.malId}`} />)}
        </Group>
        <Group label={t("Unchanged", "Unverändert")} count={plan.unchanged.length} open={expanded.includes("unchanged")} onToggle={() => toggle("unchanged")}>
            {limit => entryRows(plan.unchanged, limit, () => false)}
        </Group>
        <Button intent="text" onPress={onOther}>{t("Choose another file", "Andere Datei wählen")}</Button>
    </View>
}

function Group({ label, count, open, onToggle, note, children }: {
    label: string, count: number, open: boolean, onToggle: () => void, note?: string, children: (limit: number) => React.ReactNode
}) {
    const colors = useThemeColors()
    const Icon = open ? ChevronDown : ChevronRight
    const [limit, setLimit] = React.useState(SHOWN_PER_GROUP)
    return <View className="overflow-hidden rounded-surface bg-sm-surface-raised">
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open, disabled: count === 0 }} disabled={count === 0} onPress={onToggle}
            className="min-h-[52px] flex-row items-center gap-3 px-4 active:bg-sm-surface-control">
            <Text className={count === 0 ? "flex-1 text-[15px] text-sm-text-muted" : "flex-1 text-[15px] font-medium"}>{label}</Text>
            <Text className="text-[15px] text-sm-text-muted" style={{ fontVariant: ["tabular-nums"] }}>{count}</Text>
            {count > 0 && <Icon size={18} color={colors.smTextMuted} />}
        </Pressable>
        {open && count > 0 && <View className="border-t border-sm-line px-4 pb-2">
            {!!note && <Muted className="pt-2 text-[13px] leading-[19px]">{note}</Muted>}
            {children(limit)}
            <ShowMore hidden={count - limit} onPress={() => setLimit(limit + SHOWN_PER_GROUP)} />
        </View>}
    </View>
}

function ShowMore({ hidden, onPress }: { hidden: number, onPress: () => void }) {
    const t = useTr()
    if (hidden <= 0) return null
    return <Button intent="text" onPress={onPress}>{t(`Show more (${hidden})`, `Mehr anzeigen (${hidden})`)}</Button>
}

function EntryRow({ title, line }: { title: string, line: string }) {
    return <View className="gap-0.5 py-2">
        <Text className="text-[15px]" numberOfLines={2}>{title}</Text>
        <Muted className="text-[13px] leading-[18px]">{line}</Muted>
    </View>
}

function Summary({ t, plan, result, failedAfter }: { t: Translate, plan: ImportPlan, result: ApplyResult, failedAfter?: number }) {
    const missing = notFoundList(plan.notFound)
    const [limit, setLimit] = React.useState(SHOWN_PER_GROUP)
    return <View className="gap-3">
        <Text className="text-[15px] font-semibold">
            {importResultText(t, result, failedAfter)}
        </Text>
        {result.failed.length > 0 && <View className="gap-1">
            <Text className="text-[15px] text-sm-danger">{plural(t, result.failed.length, ["1 title could not be imported:", "{0} titles could not be imported:"], ["1 Titel konnte nicht importiert werden:", "{0} Titel konnten nicht importiert werden:"])}</Text>
            {result.failed.slice(0, limit).map(({ entry, message }) =>
                <Muted key={entry.malId} className="text-[13px] leading-[18px]">{`${entry.anilistTitle || entry.title}: ${coreErrorText(message)}`}</Muted>)}
            <ShowMore hidden={result.failed.length - limit} onPress={() => setLimit(limit + SHOWN_PER_GROUP)} />
        </View>}
        <Muted className="text-[13px] leading-[19px]">{planCounts(t, plan)}</Muted>
        {plan.notFound.length > 0 && <Button intent="secondary" onPress={() => void copyToClipboard(missing).then(() => toast.success(t("Copied", "Kopiert")))}>
            {plural(t, plan.notFound.length, ["Copy 1 title not found", "Copy {0} titles not found"], ["1 nicht gefundenen Titel kopieren", "{0} nicht gefundene Titel kopieren"])}
        </Button>}
    </View>
}
