// geschrieben nach: Aniyomi-Plan Abschnitt 5 (HostBinder: Pool aus 4 Threads, Abbruch-Tabelle) und 10.1
package com.seanime.coreaniyomi.host

import android.content.Context
import android.util.Log
import com.seanime.coreaniyomi.IAniyomiCallback
import com.seanime.coreaniyomi.IAniyomiHost
import eu.kanade.tachiyomi.animesource.AnimeSource
import eu.kanade.tachiyomi.network.HttpException
import eu.kanade.tachiyomi.source.MangaSource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.launch
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Binder of the host: loads extensions and runs source calls on a pool of 4 threads. */
class HostBinder(private val context: Context) : IAniyomiHost.Stub() {
    private val scope = CoroutineScope(SupervisorJob() + Executors.newFixedThreadPool(4).asCoroutineDispatcher())
    private val jobs = ConcurrentHashMap<String, Job>()
    private val extensions = ConcurrentHashMap<String, LoadedExtension>()
    private val sources = ConcurrentHashMap<Long, AnimeSource>()
    private val mangaSources = ConcurrentHashMap<Long, MangaSource>()

    override fun load(apkPath: String, expectedPkg: String, pinnedFingerprint: String): String =
        try {
            val ext = ExtensionLoader.load(context, apkPath, expectedPkg, pinnedFingerprint)
            unload(ext.pkg)
            extensions[ext.pkg] = ext
            ext.sources.forEach { sources[it.id] = it }
            ext.mangaSources.forEach { mangaSources[it.id] = it }
            HostRuntime.json.encodeToString(SourceCalls.wire(ext))
        } catch (e: Throwable) {
            val (kind, message) = classify(e)
            Log.w(TAG, "load failed kind=$kind")
            HostRuntime.json.encodeToString(WireFailure(kind, message))
        }

    override fun call(callId: String, sourceId: String, method: String, argsJson: String, cb: IAniyomiCallback) {
        val job = scope.launch(start = CoroutineStart.LAZY) {
            try {
                val json = when (method) {
                    "sources" -> SourceCalls.sources(extensions.values, argsJson)
                    "search" -> SourceCalls.search(source(sourceId), argsJson)
                    "episodes" -> SourceCalls.episodes(source(sourceId), argsJson)
                    "videos" -> source(sourceId).let { SourceCalls.videos(it, argsJson, SourceCalls.cookieJarOf(it)) }
                    "probe" -> Probes.run(source(sourceId), argsJson)
                    "mangaSearch" -> MangaCalls.search(mangaSource(sourceId), argsJson)
                    "mangaChapters" -> MangaCalls.chapters(mangaSource(sourceId), argsJson)
                    "mangaPages" -> MangaCalls.pages(mangaSource(sourceId), argsJson)
                    "mangaImageUrl" -> MangaCalls.imageUrl(mangaSource(sourceId), argsJson)
                    "decodeStore" -> StoreDecoder.decode(argsJson)
                    else -> throw HostFailure("unsupported", "unbekannte Methode $method")
                }
                cb.done(callId, json, null)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                val (kind, message) = classify(e)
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

    private fun classify(e: Throwable): Pair<String, String> {
        val message = e.message ?: e.javaClass.simpleName
        val kind = when {
            e is HostFailure -> e.kind
            e is LinkageError -> "linkage"
            e is HttpException -> "http"
            e is IOException && e.cause?.javaClass?.simpleName == "CloudflareBypassException" -> "cloudflare"
            else -> "source"
        }
        return kind to message
    }

    private companion object {
        const val TAG = "AniyomiHost"
    }
}
