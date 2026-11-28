// geschrieben nach: Aniyomi-Plan 11.2 (c) Ablauf 1 bis 8, 11.7 (Port für alle Apps erreichbar); java.net.ServerSocket, HTTP/1.1 (RFC 9112);
// Bildabruf wie Aniyomi HttpPageLoader (getImageUrl, wenn imageUrl fehlt, dann getImage) und MangaCoverFetcher (source.client, source.headers)
package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.network.GET
import eu.kanade.tachiyomi.network.HttpException
import eu.kanade.tachiyomi.network.awaitSuccess
import eu.kanade.tachiyomi.source.MangaSource
import eu.kanade.tachiyomi.source.model.Page
import eu.kanade.tachiyomi.source.online.HttpSource
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.Response
import okio.ByteString.Companion.decodeBase64
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.BindException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.SecureRandom
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

@Serializable
data class WireImageServerArgs(val key: String? = null)

@Serializable
data class WireImageServer(val port: Int, val key: String)

/** idleMs: time since the last image ended, -1 before the first */
@Serializable
data class WireServerBusy(val busy: Boolean, val idleMs: Long, val active: Int)

/** Failure kind of a source error (plan section 5), shared by the binder and the image server */
internal fun failureKind(e: Throwable): String = when {
    e is HostFailure -> e.kind
    e is LinkageError -> "incompatible"
    e is HttpException -> "http"
    e is IOException && e.cause?.javaClass?.simpleName == "CloudflareBypassException" -> "cloudflare"
    else -> "source"
}

/**
 * Local image server of the :aniyomi process, bound to 127.0.0.1 only. Serves
 * `GET /p/<sourceId>/<base64url {"u","i","n","c"}>/<n>.<ext>` (page) and `GET /t/<sourceId>/<base64url url>/cover.<ext>`
 * (thumbnail) through the source's client, headers and interceptors; every request needs `X-Host-Key`.
 */
class ImageServer(private val limits: Limits = Limits()) {
    data class Limits(
        val firstByteMs: Long = 30_000,
        val totalMs: Long = 60_000,
        val perSource: Int = 4,
        val queueMs: Long = 120_000,
        val maxBytes: Long = 50L * 1024 * 1024,
        val requestReadMs: Int = 10_000,
        val maxConnections: Int = 32,
    )

    /** Looks up a loaded manga source; set by the binder of the process */
    @Volatile
    var sources: (Long) -> MangaSource? = { null }

    private val lock = Any()
    private var socket: ServerSocket? = null

    @Volatile
    private var key = ByteArray(0)
    private val gates = ConcurrentHashMap<Long, Semaphore>()
    private val connections = Semaphore(limits.maxConnections)
    private val active = AtomicInteger()

    @Volatile
    private var lastEnd = 0L
    private val workers = Executors.newCachedThreadPool { r -> Thread(r, "aniyomi-image").apply { isDaemon = true } }
    private val watchdog = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "aniyomi-image-watch").apply { isDaemon = true } }

    val address: InetAddress? get() = synchronized(lock) { socket?.inetAddress }

    /** imageServer { key? }: key is 64 hex chars (32 bytes); without one the current key stays or a new one is made */
    fun startCall(argsJson: String, preferredPort: Int): WireImageServer {
        val args = HostRuntime.json.decodeFromString<WireImageServerArgs>(argsJson.ifBlank { "{}" })
        val given = args.key?.lowercase()
        if (given != null && !KEY_HEX.matches(given)) throw HostFailure("source", "Schlüssel muss 64 Hex-Zeichen haben")
        val hex = given ?: synchronized(lock) { key.takeIf { it.isNotEmpty() }?.decodeToString() } ?: newKey()
        return WireImageServer(start(hex, preferredPort), hex)
    }

    /** Starts on [preferredPort] when it is free, else on a new port; a running server keeps its port and takes the new key. */
    fun start(hexKey: String, preferredPort: Int): Int {
        require(KEY_HEX.matches(hexKey)) { "key" }
        synchronized(lock) {
            key = hexKey.encodeToByteArray()
            socket?.let { if (!it.isClosed) return it.localPort }
            val bound = open(preferredPort)
            socket = bound
            Thread({ acceptLoop(bound) }, "aniyomi-image-accept").apply { isDaemon = true }.start()
            return bound.localPort
        }
    }

    fun busy(): WireServerBusy {
        val open = active.get()
        val end = lastEnd
        val idle = if (end == 0L) -1L else nowMs() - end
        return WireServerBusy(open > 0 || (idle in 0 until BUSY_WINDOW_MS), idle, open)
    }

    fun close() {
        synchronized(lock) {
            socket?.let { runCatching { it.close() } }
            socket = null
        }
    }

    private fun open(preferredPort: Int): ServerSocket {
        if (preferredPort in 1..65535) {
            try {
                return listen(preferredPort)
            } catch (_: BindException) {
            }
        }
        return listen(0)
    }

    private fun listen(port: Int): ServerSocket {
        val s = ServerSocket()
        try {
            s.bind(InetSocketAddress(LOOPBACK, port), 16)
        } catch (e: IOException) {
            runCatching { s.close() }
            throw e
        }
        return s
    }

    private fun acceptLoop(server: ServerSocket) {
        while (!server.isClosed) {
            val client = try {
                server.accept()
            } catch (_: IOException) {
                if (server.isClosed) return else continue
            }
            if (!connections.tryAcquire()) {
                runCatching { client.close() }
                continue
            }
            try {
                workers.execute {
                    try {
                        handle(client)
                    } catch (_: IOException) {
                    } finally {
                        runCatching { client.close() }
                        connections.release()
                    }
                }
            } catch (e: RuntimeException) {
                runCatching { client.close() }
                connections.release()
            }
        }
    }

    private class Request(val method: String, val path: String, val headers: Map<String, String?>)

    private sealed class Target(val sourceId: Long) {
        class PageImage(sourceId: Long, val page: Page) : Target(sourceId)
        class Thumbnail(sourceId: Long, val url: String) : Target(sourceId)
    }

    private fun handle(client: Socket) {
        client.soTimeout = limits.requestReadMs
        val request = readRequest(BufferedInputStream(client.getInputStream())) ?: return
        val out = BufferedOutputStream(client.getOutputStream(), BUFFER)
        if (!keyMatches(request.headers["x-host-key"])) return empty(out, 403, "Forbidden")
        if (request.method != "GET") return empty(out, 405, "Method Not Allowed", "Allow: GET\r\n")
        val target = parse(request.path) ?: return empty(out, 404, "Not Found")
        val source = sources(target.sourceId)
            ?: return failure(out, "not-loaded", "Quelle ${target.sourceId} nicht geladen")
        active.incrementAndGet()
        try {
            val gate = gates.computeIfAbsent(target.sourceId) { Semaphore(limits.perSource, true) }
            if (!gate.tryAcquire(limits.queueMs, TimeUnit.MILLISECONDS)) {
                return failure(out, "busy", "mehr als ${limits.perSource} Bilder offen nach ${limits.queueMs} ms")
            }
            try {
                serve(source, target, client, out)
            } finally {
                gate.release()
            }
        } finally {
            lastEnd = nowMs()
            active.decrementAndGet()
        }
    }

    private fun serve(source: MangaSource, target: Target, client: Socket, out: OutputStream) {
        val started = System.nanoTime()
        val response = try {
            runBlocking { withTimeout(limits.firstByteMs) { fetch(source, target) } }
        } catch (e: TimeoutCancellationException) {
            return failure(out, "timeout", "kein Bild nach ${limits.firstByteMs} ms")
        } catch (e: Exception) {
            return failure(out, failureKind(e), e.message ?: e.javaClass.simpleName)
        } catch (e: LinkageError) {
            return failure(out, failureKind(e), e.message ?: e.javaClass.simpleName)
        }
        response.use { r ->
            if (!r.isSuccessful) return failure(out, "http", "HTTP ${r.code}")
            val body = r.body
            val length = body.contentLength()
            if (length > limits.maxBytes) return failure(out, "too-large", "Bild größer als ${limits.maxBytes} Bytes")
            val leftMs = limits.totalMs - (System.nanoTime() - started) / 1_000_000
            if (leftMs <= 0) return failure(out, "timeout", "kein Bild nach ${limits.totalMs} ms")
            val expired = AtomicBoolean(false)
            val timer = watchdog.schedule({
                expired.set(true)
                runCatching { r.close() }
                runCatching { client.close() }
            }, leftMs, TimeUnit.MILLISECONDS)
            try {
                val head = StringBuilder("HTTP/1.1 200 OK\r\n")
                    .append("Content-Type: ").append(body.contentType()?.toString() ?: "application/octet-stream").append("\r\n")
                if (length >= 0) head.append("Content-Length: ").append(length).append("\r\n")
                head.append(COMMON_HEADERS).append("\r\n")
                out.write(head.toString().encodeToByteArray())
                stream(body.byteStream(), out, expired)
                out.flush()
            } finally {
                timer.cancel(false)
            }
        }
    }

    /** Copies at most maxBytes; a larger or expired image ends the connection (the client sees a cut-off body) */
    private fun stream(input: InputStream, out: OutputStream, expired: AtomicBoolean) {
        val buffer = ByteArray(BUFFER)
        var total = 0L
        while (!expired.get()) {
            val n = input.read(buffer)
            if (n < 0) return
            total += n
            if (total > limits.maxBytes) throw IOException("Bild größer als ${limits.maxBytes} Bytes")
            out.write(buffer, 0, n)
        }
        throw IOException("Zeitlimit")
    }

    private suspend fun fetch(source: MangaSource, target: Target): Response {
        val http = source as? HttpSource ?: throw HostFailure("unsupported", "Quelle ${source.id} hat keine Bilder")
        return when (target) {
            is Target.PageImage -> {
                val page = target.page
                if (page.imageUrl.isNullOrBlank()) {
                    val url = http.getImageUrl(page)
                    if (url.isBlank()) throw HostFailure("source", "leere Bildadresse")
                    page.imageUrl = url
                }
                http.getImage(page)
            }
            is Target.Thumbnail -> http.client.newCall(GET(target.url, http.headers)).awaitSuccess()
        }
    }

    private fun parse(path: String): Target? {
        val parts = path.substringBefore('?').split('/')
        if (parts.size != 5 || parts[0].isNotEmpty()) return null
        val sourceId = parts[2].toLongOrNull() ?: return null
        val token = parts[3].decodeBase64()?.utf8() ?: return null
        val file = FILE.matchEntire(parts[4]) ?: return null
        return when (parts[1]) {
            "p" -> {
                val obj = runCatching { HostRuntime.json.parseToJsonElement(token) as? JsonObject }.getOrNull() ?: return null
                val index = runCatching { obj["n"]?.jsonPrimitive?.intOrNull }.getOrNull() ?: return null
                if (index < 0 || file.groupValues[1] != index.toString()) return null
                val url = runCatching { obj["u"]?.jsonPrimitive?.contentOrNull }.getOrNull() ?: ""
                val imageUrl = runCatching { obj["i"]?.jsonPrimitive?.contentOrNull }.getOrNull()?.takeIf { it.isNotBlank() }
                if (url.isBlank() && imageUrl == null) return null
                Target.PageImage(sourceId, Page(index, url, imageUrl))
            }
            "t" -> {
                if (file.groupValues[1] != "cover") return null
                if (!token.startsWith("https://") && !token.startsWith("http://")) return null
                Target.Thumbnail(sourceId, token)
            }
            else -> null
        }
    }

    /** Request line and headers, at most 8 KiB; null when malformed */
    private fun readRequest(input: InputStream): Request? {
        var budget = MAX_HEAD
        fun line(): String? {
            val sb = StringBuilder()
            while (true) {
                val b = input.read()
                if (b < 0 || --budget < 0) return null
                if (b == '\n'.code) return sb.toString().removeSuffix("\r")
                sb.append(b.toChar())
            }
        }
        val first = line()?.split(' ') ?: return null
        if (first.size != 3 || !first[2].startsWith("HTTP/1.")) return null
        val headers = HashMap<String, String?>()
        while (true) {
            val h = line() ?: return null
            if (h.isEmpty()) break
            val colon = h.indexOf(':')
            if (colon <= 0) return null
            val name = h.substring(0, colon).trim().lowercase()
            // a repeated header counts as missing
            headers[name] = if (headers.containsKey(name)) null else h.substring(colon + 1).trim()
        }
        return Request(first[0], first[1], headers)
    }

    /** Constant time for keys of the right length */
    private fun keyMatches(given: String?): Boolean {
        val expected = key
        if (given == null || expected.isEmpty()) return false
        val g = given.lowercase().encodeToByteArray()
        var diff = g.size xor expected.size
        for (i in expected.indices) diff = diff or (expected[i].toInt() xor (if (i < g.size) g[i].toInt() else 0))
        return diff == 0
    }

    private fun empty(out: OutputStream, status: Int, reason: String, extra: String = "") {
        out.write("HTTP/1.1 $status $reason\r\nContent-Length: 0\r\n$extra$COMMON_HEADERS\r\n".encodeToByteArray())
        out.flush()
    }

    /** 409 not loaded, 503 queue full, 504 time, else 502; header X-Host-Failure and JSON { kind, message } */
    private fun failure(out: OutputStream, kind: String, message: String) {
        val (status, reason) = when (kind) {
            "not-loaded" -> 409 to "Conflict"
            "busy" -> 503 to "Service Unavailable"
            "timeout" -> 504 to "Gateway Timeout"
            else -> 502 to "Bad Gateway"
        }
        val body = HostRuntime.json.encodeToString(WireFailure(kind, message)).encodeToByteArray()
        val head = "HTTP/1.1 $status $reason\r\nContent-Type: application/json; charset=utf-8\r\n" +
            "Content-Length: ${body.size}\r\nX-Host-Failure: $kind\r\n$COMMON_HEADERS\r\n"
        out.write(head.encodeToByteArray())
        out.write(body)
        out.flush()
    }

    companion object {
        /** One server per process: a new binder after a service restart takes over the running server */
        val shared: ImageServer by lazy { ImageServer() }

        const val BUSY_WINDOW_MS = 60_000L
        private const val BUFFER = 64 * 1024
        private const val MAX_HEAD = 8 * 1024
        private const val COMMON_HEADERS = "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n"
        private val KEY_HEX = Regex("[0-9a-f]{64}")
        private val FILE = Regex("([a-z0-9]{1,16})\\.([A-Za-z0-9]{1,5})")
        private val LOOPBACK: InetAddress = InetAddress.getByAddress(byteArrayOf(127, 0, 0, 1))

        fun newKey(): String {
            val bytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
            return bytes.joinToString("") { "%02x".format(it.toInt() and 0xff) }
        }

        private fun nowMs() = System.nanoTime() / 1_000_000
    }
}
