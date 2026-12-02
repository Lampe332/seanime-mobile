// geschrieben nach: Aniyomi-Plan Abschnitt 5 (HostBinder: Pool aus 4 Threads, Abbruch-Tabelle) und 10.1
package com.seanime.coreaniyomi.host

import android.app.Application
import android.content.Context
import android.util.Log
import com.seanime.coreaniyomi.IAniyomiCallback
import com.seanime.coreaniyomi.IAniyomiHost
import eu.kanade.tachiyomi.animesource.AnimeSource
import eu.kanade.tachiyomi.animesource.ConfigurableAnimeSource
import eu.kanade.tachiyomi.animesource.PreferenceScreen
import eu.kanade.tachiyomi.source.ConfigurableSource
import eu.kanade.tachiyomi.source.MangaSource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.launch
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import uy.kohesive.injekt.Injekt
import uy.kohesive.injekt.api.get

/** Binder of the host: loads extensions and runs source calls on a pool of 4 threads. */
class HostBinder(private val context: Context) : IAniyomiHost.Stub() {
    private val scope = CoroutineScope(SupervisorJob() + Executors.newFixedThreadPool(4).asCoroutineDispatcher())
    private val jobs = ConcurrentHashMap<String, Job>()
    private val extensions = ConcurrentHashMap<String, LoadedExtension>()
    private val sources = ConcurrentHashMap<Long, AnimeSource>()
    private val mangaSources = ConcurrentHashMap<Long, MangaSource>()
    private val prefs by lazy { context.getSharedPreferences(PREFS, Context.MODE_PRIVATE) }

    init {
        // the process-wide image server serves the sources of the newest binder
        ImageServer.shared.sources = { mangaSources[it] }
    }

    override fun load(apkPath: String, expectedPkg: String, pinnedFingerprint: String): String =
        try {
            val (pkg, kind) = ExtensionLoader.expected(expectedPkg)
            val ext = ExtensionLoader.load(context, apkPath, pkg, pinnedFingerprint, kind)
            unload(ext.pkg)
            extensions[ext.pkg] = ext
            ext.sources.forEach { sources[it.id] = it }
            ext.mangaSources.forEach { mangaSources[it.id] = it }
            HostRuntime.json.encodeToString(SourceCalls.wire(ext))
        } catch (e: Throwable) {
            val (kind, message) = classify(e)
            Log.w(TAG, "load failed kind=$kind: $message", e)
            HostRuntime.json.encodeToString(WireFailure(kind, message))
        }

    override fun call(callId: String, sourceId: String, method: String, argsJson: String, cb: IAniyomiCallback) {
        val job = scope.launch(start = CoroutineStart.LAZY) {
            try {
                val json = when (method) {
                    "sources" -> SourceCalls.sources(extensions.values, argsJson)
                    "search" -> SourceCalls.search(source(sourceId), argsJson)
                    "popular" -> SourceCalls.popular(source(sourceId), argsJson)
                    "latest" -> SourceCalls.latest(source(sourceId), argsJson)
                    "episodes" -> SourceCalls.episodes(source(sourceId), argsJson)
                    "videos" -> source(sourceId).let { SourceCalls.videos(it, argsJson, SourceCalls.cookieJarOf(it)) }
                    "probe" -> Probes.run(source(sourceId), argsJson)
                    "seasons" -> SourceCalls.seasons(source(sourceId), argsJson)
                    "preferences" -> PreferenceCalls.list(preferences(sourceId).second)
                    "setPreference" -> preferences(sourceId).let { (id, list) -> PreferenceCalls.set(id, list, argsJson, ::store) }
                    "mangaSearch" -> MangaCalls.search(mangaSource(sourceId), argsJson)
                    "mangaPopular" -> MangaCalls.popular(mangaSource(sourceId), argsJson)
                    "mangaLatest" -> MangaCalls.latest(mangaSource(sourceId), argsJson)
                    "mangaChapters" -> MangaCalls.chapters(mangaSource(sourceId), argsJson)
                    "mangaPages" -> MangaCalls.pages(mangaSource(sourceId), argsJson)
                    "mangaImageUrl" -> MangaCalls.imageUrl(mangaSource(sourceId), argsJson)
                    "decodeStore" -> StoreDecoder.decode(argsJson)
                    "imageServer" -> imageServer(argsJson)
                    "serverBusy" -> HostRuntime.json.encodeToString(ImageServer.shared.busy())
                    else -> throw HostFailure("unsupported", "unbekannte Methode $method")
                }
                cb.done(callId, json, null)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                val (kind, message) = classify(e)
                Log.w(TAG, "$method $sourceId failed kind=$kind: $message", e)
                cb.failed(callId, kind, message)
            } finally {
                jobs.remove(callId)
            }
        }
        jobs[callId] = job
        job.start()
    }

    override fun cancel(callId: String) {
        jobs.remove(callId)?.cancel()
    }

    override fun unload(pkg: String) {
        val old = extensions.remove(pkg) ?: return
        old.sources.forEach { sources.remove(it.id) }
        old.mangaSources.forEach { mangaSources.remove(it.id) }
    }

    private fun source(sourceId: String): AnimeSource {
        val id = sourceId.toLongOrNull() ?: throw HostFailure("not-loaded", "ungültige Quell-ID $sourceId")
        return sources[id] ?: throw HostFailure("not-loaded", "Quelle $sourceId nicht geladen")
    }

    /** A loaded manga source; an anime source with this id is unsupported */
    private fun mangaSource(sourceId: String): MangaSource {
        val id = sourceId.toLongOrNull() ?: throw HostFailure("not-loaded", "ungültige Quell-ID $sourceId")
        mangaSources[id]?.let { return it }
        if (sources.containsKey(id)) throw HostFailure("unsupported", "Quelle $sourceId ist keine Manga-Quelle")
        throw HostFailure("not-loaded", "Quelle $sourceId nicht geladen")
    }

    private fun store(name: String) = Injekt.get<Application>().getSharedPreferences(name, Context.MODE_PRIVATE)

    /** The source's preference screen over source_<id>, anime or manga (3.1) */
    private fun preferences(sourceId: String): Pair<Long, List<SourcePref>> {
        val id = sourceId.toLongOrNull() ?: throw HostFailure("not-loaded", "ungültige Quell-ID $sourceId")
        val setup: (PreferenceScreen) -> Unit = when (val s: Any? = sources[id] ?: mangaSources[id]) {
            is ConfigurableAnimeSource -> s::setupPreferenceScreen
            is ConfigurableSource -> s::setupPreferenceScreen
            null -> throw HostFailure("not-loaded", "Quelle $sourceId nicht geladen")
            else -> throw HostFailure("unsupported", "Quelle $sourceId hat keine Einstellungen")
        }
        return id to AndroidPreferences.screen(Injekt.get<Application>(), store(PreferenceCalls.storeName(id)), setup)
    }

    /** imageServer { key? } -> { port, key }; the port is kept in the private preferences for the next process */
    private fun imageServer(argsJson: String): String {
        val answer = ImageServer.shared.startCall(argsJson, prefs.getInt(PORT, 0))
        prefs.edit().putInt(PORT, answer.port).apply()
        return HostRuntime.json.encodeToString(answer)
    }

    private fun classify(e: Throwable): Pair<String, String> = failureKind(e) to failureMessage(e)

    private companion object {
        const val TAG = "AniyomiHost"
        const val PREFS = "aniyomi-image-server"
        const val PORT = "port"
    }
}
