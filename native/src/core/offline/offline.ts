// geschrieben nach: Befund der Offline-Schnittstellen der App (Form von Snapshot, Item und Ereignis: native/src/api/types MobileOffline_*, Aufrufer und Felder der Anfragen in native/src/api/hooks/mobile-offline.hooks.ts, offline-library.ts, onlinestream-source.ts), docs/NATIVE-UMBAU.md (Verhalten: Warteschlange, „Nur WLAN“, Fehlerklassen, Ablage je Folge, Fortsetzen), docs/EIGENER-KERN.md §4m (Quelle über die Erweiterung) und §4o (Lader, Phase 4b-B; Hintergrund-Kette, Bremse, Bilder und Angaben, Phase 4b-C1; alte Downloads des Servers, Phase 4c), RFC 9110 §10.2.3 (Retry-After), React-Native-Doku „Headless JS“ (Zeitgeber, während die App nicht vorn ist); kein Server-Quelltext

import { eq } from "drizzle-orm"
import { inOrder } from "../database/database"
import { anilistMedia, offlineItems, offlineSettings, watchPositions } from "../database/schema"
import { CoreError, errorText } from "../errors"
import { watchedToDelete } from "./auto-delete"
import { appSwitchesOf, incognitoOn } from "../settings/incognito"
import { storedEntry } from "../anilist/store"
import { episodesToPrefetch, prefetchBlock, watchingEpisode } from "./prefetch"
import { isRecord, type Json, recordOf, text, withoutUndefined } from "../values"
import type { OfflineEnvironment, OfflineItem, OfflineSnapshot, Row, Service, Source } from "./types"
import { change, networkChanged, pump, snapshotOf, store, tell, wantsToLoad } from "./queue"
import { assetsOf, handedOn, oldAssets, rememberOld, serviceOf } from "./service"
import { headersOf, picturesOf, subtitlesOf } from "./plan"

/*
 * Episodes saved for watching without a network (area `offline`). The queue, its states and the tries
 * after a failure live here and in core.db; the files are loaded by the device's loader (download/loader.ts), one run
 * per episode: the picture's file (a plain file, or the segments of an HLS stream joined to one), its own sound when
 * the stream has one, and the subtitles. The source of an episode queued from a list is asked from its provider's
 * extension when its turn comes (streams/onlinestream.ts), because the addresses of providers stop working after a
 * while; an episode saved from the player brings its address along.
 *
 * The answers and the event have the form the screens know from the server: the whole snapshot each time.
 */

// ---- the request's fields ----

function mediaIdOf(body: Json): number {
    const value = body.mediaId
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) throw new CoreError("mediaId is required", 400)
    return value
}

/** One episode in one audio is one download, whoever queued it; the id is also the name of its folder */
function idOf(mediaId: number, episode: string, dubbed: boolean): string {
    return `${mediaId}-${episode}-${dubbed ? "dub" : "sub"}`.replace(/[^A-Za-z0-9.-]/g, "_")
}

type NewEpisode = Pick<OfflineItem, "mediaId" | "provider" | "episode" | "dubbed" | "quality" | "server" | "title" | "coverUrl" | "bannerUrl" | "episodeTitle" | "episodeImageUrl" | "episodeDescription" | "wifiOnly"> & { key: string }

/**
 * What the kept lists know about the anime (the title as AniList sent it, anilist_media), so that the downloads' page
 * can describe it without a network. Only what is there; an anime the lists do not hold brings nothing.
 */
async function detailsOf(s: Service, mediaId: number): Promise<Partial<OfflineItem>> {
    try {
        const database = await s.environment.core.database()
        const media = (await inOrder(database, () => database.select({ content: anilistMedia.content }).from(anilistMedia).where(eq(anilistMedia.anilistId, mediaId))))[0]?.content
        if (!isRecord(media)) return {}
        const amount = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined
        const genres = (Array.isArray(media.genres) ? media.genres : []).filter((genre): genre is string => typeof genre === "string" && genre !== "")
        return withoutUndefined({
            description: text(media.description) || undefined,
            genres: genres.length > 0 ? genres : undefined,
            year: amount(media.seasonYear) ?? amount(isRecord(media.startDate) ? media.startDate.year : undefined),
            format: text(media.format) || undefined,
            totalEpisodes: amount(media.episodes),
            duration: amount(media.duration),
            score: amount(media.meanScore),
        })
    }
    catch {
        return {}
    }
}

/**
 * Puts an episode at the end of the queue. One that is already there stays as it is, unless it has failed: then it is
 * queued anew with what the request says. Returns the row and whether it was put in now.
 */
async function enqueue(s: Service, wanted: NewEpisode, source: Source): Promise<{ row: Row, added: boolean }> {
    const id = idOf(wanted.mediaId, wanted.episode, wanted.dubbed)
    // everything waited for comes before the look at the queue: from there on no other request comes in between
    const details = await detailsOf(s, wanted.mediaId)
    while (s.leaving.has(id)) await s.leaving.get(id)
    const known = s.rows.get(id)
    if (known && known.item.status !== "failed") {
        // queued ahead and now wanted by the user: it loads like every other episode
        if (known.item.wifiOnly === true && wanted.wifiOnly !== true) await change(s, known, { wifiOnly: undefined })
        return { row: known, added: false }
    }
    const order = known?.item.order ?? [...s.rows.values()].reduce((highest, row) => Math.max(highest, row.item.order), 0) + 1
    const item: OfflineItem = {
        ...details,
        ...withoutUndefined(Object.fromEntries(Object.entries(wanted).map(([name, value]) => [name, value === "" ? undefined : value])) as Partial<NewEpisode>),
        id,
        key: wanted.key || id,
        status: "queued",
        ready: false,
        mediaId: wanted.mediaId,
        provider: wanted.provider,
        episode: wanted.episode,
        dubbed: wanted.dubbed,
        quality: wanted.quality,
        server: wanted.server,
        // not known before the files are there; the screens compare by `dubbed` then
        audioLanguage: "",
        progress: 0,
        bytes: 0,
        position: known?.item.position ?? 0,
        ...(known?.item.positionAt ? { positionAt: known.item.positionAt } : {}),
        files: {},
        order,
        metadataSaved: false,
    }
    // a failed run may have left parts; "": nothing says what they belong to
    const row: Row = { item, source: known ? { ...source, kept: known.source.kept ?? "" } : source, tries: 0, retryAt: 0 }
    s.rows.set(id, row)
    await store(s, row)
    return { row, added: true }
}

// ---- the answers ----

/** GET /api/v1/mobile-offline/snapshot */
export async function offlineSnapshot(environment: OfflineEnvironment): Promise<OfflineSnapshot> {
    const s = await serviceOf(environment)
    await deleteLeftOver(s).catch((error: unknown) => s.environment.device.told?.(`watched download not deleted: ${errorText(error)}`))
    return snapshotOf(s)
}

/** POST /api/v1/mobile-offline/batch: queues the picked episodes of an anime; returns how many were new */
export async function offlineBatch(environment: OfflineEnvironment, body: unknown): Promise<number> {
    const request = recordOf(body)
    const mediaId = mediaIdOf(request)
    const provider = text(request.provider)
    if (provider === "") throw new CoreError("provider is required", 400)
    const s = await serviceOf(environment)
    let added = 0
    for (const episode of (Array.isArray(request.episodes) ? request.episodes : []).filter(isRecord)) {
        // downloads take whole episode numbers only
        if (typeof episode.number !== "number" || !Number.isInteger(episode.number) || episode.number < 0) continue
        const result = await enqueue(s, {
            key: "",
            mediaId,
            provider,
            episode: String(episode.number),
            dubbed: request.dubbed === true,
            quality: text(request.quality) || "Auto",
            server: text(request.server),
            title: text(request.title),
            coverUrl: text(request.coverUrl),
            bannerUrl: text(request.bannerUrl),
            episodeTitle: text(episode.title),
            episodeImageUrl: text(episode.image),
            episodeDescription: text(episode.description),
        }, {})
        if (result.added) added += 1
    }
    if (added > 0) tell(s)
    pump(s)
    return added
}

/** POST /api/v1/mobile-offline/download: saves the episode the player has open, from the address it plays */
export async function offlineDownload(environment: OfflineEnvironment, body: unknown): Promise<OfflineItem> {
    const request = recordOf(body)
    const mediaId = mediaIdOf(request)
    const url = text(request.url)
    if (!/^https?:\/\//i.test(url)) throw new CoreError("url is required", 400)
    const episode = text(request.episode)
    if (!/^\d+$/.test(episode)) throw new CoreError("episode is required", 400)
    const s = await serviceOf(environment)
    const { row, added } = await enqueue(s, {
        key: text(request.key),
        mediaId,
        provider: "",
        episode,
        dubbed: request.dubbed === true,
        quality: text(request.quality) || "Auto",
        server: "",
        title: text(request.title),
        coverUrl: text(request.coverUrl),
        bannerUrl: text(request.bannerUrl),
        episodeTitle: text(request.episodeTitle),
        episodeImageUrl: text(request.episodeImageUrl),
        episodeDescription: text(request.episodeDescription),
    }, { direct: { url, type: text(request.type), headers: headersOf(request.headers), subtitles: subtitlesOf(request.subtitles) } })
    if (added) tell(s)
    pump(s)
    return withoutUndefined({ ...row.item })
}

/** POST /api/v1/mobile-offline/action: pause, resume, retry, remove */
export async function offlineAction(environment: OfflineEnvironment, body: unknown): Promise<true> {
    const request = recordOf(body)
    const s = await serviceOf(environment)
    const row = s.rows.get(text(request.id))
    if (!row) throw new CoreError("invalid id")
    const { loader } = s.environment.device
    const id = row.item.id
    switch (request.action) {
        case "pause":
            if (wantsToLoad(row)) {
                await change(s, row, { status: "paused" })
                // the part on disk stays for the time it goes on
                await loader.cancel(id).catch(() => undefined)
            }
            break
        case "resume":
            if (row.item.status === "paused") {
                row.tries = 0
                row.retryAt = 0
                await change(s, row, { status: "queued" })
            }
            break
        case "retry":
            if (row.item.status === "failed") {
                row.tries = 0
                row.retryAt = 0
                row.source = { ...row.source, spare: undefined, others: undefined }
                await change(s, row, { status: "queued", failure: undefined, error: undefined })
            }
            break
        case "remove":
            await removeRow(s, row)
            break
        default:
            throw new CoreError("invalid action", 400)
    }
    pump(s)
    return true
}

/** Removes an episode: its entry and its files, also those of an episode the server saved */
async function removeRow(s: Service, row: Row): Promise<void> {
    const id = row.item.id
    // asked for twice at once: the first one does it
    if (s.rows.get(id) !== row) return
    let left = () => {}
    s.leaving.set(id, new Promise(resolve => { left = resolve }))
    s.rows.delete(id)
    s.active.delete(id)
    try {
        // the table first: a folder that cannot be deleted must not bring its episode back after a restart
        try {
            const database = await s.environment.core.database()
            await inOrder(database, () => database.delete(offlineItems).where(eq(offlineItems.id, id)))
        }
        catch (error) {
            s.rows.set(id, row)
            if (row.item.status === "resolving" || row.item.status === "downloading") s.active.add(id)
            throw error
        }
        tell(s)
        await removeFiles(s, row)
    }
    finally {
        s.leaving.delete(id)
        left()
    }
}

/** The files of an episode that left the queue; a folder that cannot be deleted is only told */
async function removeFiles(s: Service, row: Row): Promise<void> {
    const { loader, root, removeFolder, oldRoot: serverRoot, told } = s.environment.device
    const id = row.item.id
    const stays = () => told?.(`offline: the folder of a deleted episode stays, ${id}`)
    if (row.source.old) {
        // taken over from the server (§4o): the server is gone, so its files go with the entry; a
        // picture another of its episodes still shows stays
        rememberOld(s)
        if (serverRoot) {
            await removeFolder(`${serverRoot}/episodes/${id}`).catch(stays)
            for (const asset of assetsOf(row.item)) if (!oldAssets.has(asset)) await removeFolder(`${serverRoot}/artwork/${asset}`).catch(() => undefined)
        }
        return
    }
    // the loader lets go of the files first
    await loader.forget(id).catch(() => undefined)
    await removeFolder(`${root}/episodes/${id}`).catch(stays)
    for (const picture of picturesOf(row.item)) await removeFolder(`${root}/artwork/${picture.name}`).catch(() => undefined)
}

/** "Delete watched episodes" (auto-delete.ts) after `row` was watched; the server's old episodes stay */
async function deleteWatched(s: Service, row: Row): Promise<void> {
    const mode = (await appSwitchesOf(s.environment.core)).deleteWatchedEpisodes
    const own = [...s.rows.values()].filter(other => !other.source.old)
    for (const id of watchedToDelete(own.map(other => other.item), row.item, mode)) {
        const other = s.rows.get(id)
        if (other) await removeRow(s, other)
    }
}

/** The app ended while a watched episode still played: what its player's stop would have deleted goes with the next start */
async function deleteLeftOver(s: Service): Promise<void> {
    for (const row of [...s.rows.values()]) {
        if (!row.source.watched || handedOn.has(row.item.id) || s.rows.get(row.item.id) !== row) continue
        await deleteWatched(s, row)
        if (s.rows.get(row.item.id) !== row) continue
        row.source = { ...row.source, watched: undefined }
        await store(s, row)
    }
}

/** POST /api/v1/mobile-offline/settings */
export async function setOfflineSettings(environment: OfflineEnvironment, body: unknown): Promise<true> {
    const wifiOnly = recordOf(body).wifiOnly === true
    const s = await serviceOf(environment)
    s.wifiOnly = wifiOnly
    const database = await s.environment.core.database()
    const values = { id: 1, wifiOnly, changedAt: s.environment.core.now() }
    await inOrder(database, () => database.insert(offlineSettings).values(values).onConflictDoUpdate({ target: offlineSettings.id, set: values }))
    await networkChanged(s)
    return true
}

/**
 * POST /api/v1/mobile-offline/position: where the user stopped watching a saved episode.
 * `watched: true` (the player's 80 % or the end) notes the episode as watched and hands it on for the list's progress
 * (`environment.watched`): with `playing: true` right at the 80 %, else when the player stops. Only then "Delete watched
 * episodes" runs, and what the 80 % handed on is not handed on again. In incognito mode nothing is kept and nothing deleted.
 */
export async function offlinePosition(environment: OfflineEnvironment, body: unknown): Promise<true> {
    const request = recordOf(body)
    const s = await serviceOf(environment)
    const row = s.rows.get(text(request.id))
    if (!row) throw new CoreError("invalid id")
    if (await incognitoOn(s.environment.core)) return true
    const position = typeof request.positionMs === "number" && Number.isFinite(request.positionMs) ? Math.max(0, Math.round(request.positionMs)) : 0
    const watched = request.watched === true
    const playing = request.playing === true
    const now = s.environment.core.now()
    const known = handedOn.has(row.item.id) || row.source.watched === true
    if (watched && playing) handedOn.add(row.item.id)
    row.item = { ...row.item, position, positionAt: now, ...(watched ? { watchedAt: now } : {}) }
    if (watched) row.source = { ...row.source, watched: playing ? true : undefined }
    await store(s, row)
    // the app starts a saved episode from its snapshot: without this it knew the place of the last time only
    tell(s)
    if (watched) {
        const episodeNumber = Number(row.item.episode)
        if (!playing) handedOn.delete(row.item.id)
        // only noted by a failure: the queue of the lists keeps what can't be sent now (changes.ts)
        const listed = !known && Number.isInteger(episodeNumber) && episodeNumber > 0
            ? environment.watched?.({ mediaId: row.item.mediaId, episodeNumber, totalEpisodes: Number(row.item.totalEpisodes) || 0 })
                .catch((error: unknown) => s.environment.device.told?.(`progress of a watched download not kept: ${errorText(error)}`))
            : undefined
        if (!playing) {
            await deleteWatched(s, row)
            pump(s)
        }
        // the next episodes, from the same provider in the same audio; an episode saved from the player has no provider
        if (!known && row.item.provider !== "") {
            await prefetch(s, [{ mediaId: row.item.mediaId, episode: Number(row.item.episode), provider: row.item.provider, dubbed: row.item.dubbed }])
                .catch(error => s.environment.device.told?.(`download next episodes broke: ${errorText(error)}`))
        }
        await listed
    }
    return true
}

// ---- "Download next episodes automatically" (prefetch.ts) ----

type PrefetchCandidate = { mediaId: number, episode: number, provider: string, dubbed: boolean }

/** How many anime the start of the app looks at, the ones played last first */
const PREFETCH_ANIME = 10

const pictureOf = (value: unknown): string => isRecord(value) ? text(value.extraLarge) || text(value.large) || text(value.medium) : ""

/** Queues the next episodes of these anime when the rules of prefetch.ts allow it; returns a line for the log */
async function prefetch(s: Service, candidates: PrefetchCandidate[]): Promise<string> {
    const { core, device, episodes } = s.environment
    const switches = await appSwitchesOf(core)
    const count = switches.prefetchEpisodes
    const freeBytes = count > 0 && device.freeBytes ? await device.freeBytes().catch(() => null) : null
    const block = prefetchBlock({ count, incognito: switches.incognitoMode, network: s.network, freeBytes })
    if (block !== "" || !episodes) return `nothing ahead (${block || "no episode list"})`
    const database = await core.database()
    let added = 0
    const queueNext = async (candidate: PrefetchCandidate) => {
        const entry = await storedEntry(database, "ANIME", candidate.mediaId)
        // only what is on the "Watching" list
        if (entry?.status !== "CURRENT") return
        const at = watchingEpisode(typeof entry.progress === "number" ? entry.progress : 0, candidate.episode)
        const saved = new Set([...s.rows.values()].filter(row => row.item.mediaId === candidate.mediaId).map(row => row.item.episode))
        // the episodes are built only when one could be wanted (that may ask the network for their details)
        if (episodesToPrefetch(at, count, Number.MAX_SAFE_INTEGER, saved).length === 0) return
        const built = await episodes(candidate.mediaId)
        const names = isRecord(built.media.title) ? built.media.title : {}
        const title = text(names.userPreferred) || text(names.romaji) || text(names.english)
        for (const number of episodesToPrefetch(at, count, built.out, saved)) {
            const episode = built.episodes.find(other => other.episodeNumber === number) ?? {}
            const metadata = isRecord(episode.episodeMetadata) ? episode.episodeMetadata : {}
            const result = await enqueue(s, {
                key: "",
                mediaId: candidate.mediaId,
                provider: candidate.provider,
                episode: String(number),
                dubbed: candidate.dubbed,
                quality: "Auto",
                server: "",
                title,
                coverUrl: pictureOf(built.media.coverImage),
                bannerUrl: text(built.media.bannerImage),
                episodeTitle: text(episode.episodeTitle),
                episodeImageUrl: text(metadata.image),
                episodeDescription: text(metadata.summary) || text(metadata.overview),
                // also after it is queued: never on mobile data, whatever the "Wi-Fi only" setting says
                wifiOnly: true,
            }, {})
            if (result.added) added += 1
        }
    }
    // an anime whose episodes can't be asked now does not hold up the others, nor what is queued already
    let broken: unknown = null
    for (const candidate of candidates) await queueNext(candidate).catch(error => { broken ??= error ?? new Error("unknown") })
    if (added > 0) tell(s)
    pump(s)
    if (broken !== null && added === 0) throw broken
    return `${added} episode(s) queued ahead`
}

/**
 * POST /api/v1/mobile-offline/prefetch: queues the next episodes of the anime being watched online (prefetch.ts).
 * `providers` is the provider picked per anime (by AniList number), `fallback` the one picked last anywhere, `dubbed`
 * the audio per anime; with `mediaId` only that anime, else the ones with a watch position, played last first. An
 * anime played from a torrent or a file has no provider here and is passed over (the downloads load from providers).
 */
export async function offlinePrefetch(environment: OfflineEnvironment, body: unknown): Promise<string> {
    const request = recordOf(body)
    const providers = isRecord(request.providers) ? request.providers : {}
    const dubbed = isRecord(request.dubbed) ? request.dubbed : {}
    const fallback = text(request.fallback)
    const only = typeof request.mediaId === "number" ? request.mediaId : null
    const s = await serviceOf(environment)
    const database = await s.environment.core.database()
    const now = s.environment.core.now()
    const positions = (await inOrder(database, () => database.select().from(watchPositions)))
        .filter(row => row.kind === "onlinestream" && (row.expiresAt === null || row.expiresAt > now) && (only === null || row.mediaId === only))
        .sort((a, b) => b.changedAt - a.changedAt)
        .slice(0, PREFETCH_ANIME)
    const candidates = positions.map(row => ({
        mediaId: row.mediaId,
        episode: row.episodeNumber,
        provider: text(providers[String(row.mediaId)]) || fallback,
        dubbed: dubbed[String(row.mediaId)] === true,
    })).filter(candidate => candidate.provider !== "")
    return prefetch(s, candidates)
}

/**
 * POST /api/v1/mobile-offline/network: the screens' report of the network, as they give it to the server. The core
 * hears the device itself (OfflineDevice.onNetwork); the report says the same and is taken the same way.
 */
export async function offlineNetwork(environment: OfflineEnvironment, body: unknown): Promise<true> {
    const request = recordOf(body)
    const s = await serviceOf(environment)
    const network = { known: true, connected: request.connected !== false, metered: request.metered === true }
    if (network.known !== s.network.known || network.connected !== s.network.connected || network.metered !== s.network.metered) {
        s.network = network
        await networkChanged(s)
    }
    return true
}
