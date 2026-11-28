package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.source.model.FilterList
import eu.kanade.tachiyomi.source.model.MangasPage
import eu.kanade.tachiyomi.source.model.Page
import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SManga
import eu.kanade.tachiyomi.source.online.HttpSource
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.Headers
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.ByteString.Companion.encodeUtf8
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Socket
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

private const val ORIGIN = "https://origin.example.invalid"
private const val REFERER = "$ORIGIN/"

/** Origin of the test source, answered by its own interceptor: images only with the source's Referer header */
private class TestOrigin : Interceptor {
    val gate = CountDownLatch(1)
    val inGate = AtomicInteger()
    val maxInGate = AtomicInteger()

    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        val path = request.url.encodedPath
        if (request.header("Referer") != REFERER) return answer(request, 403, ByteArray(0), "text/plain")
        return when {
            path.startsWith("/img/") -> answer(request, 200, image(path.removePrefix("/img/").substringBefore('.').toInt()), "image/png")
            path.startsWith("/page/") -> answer(request, 200, "$ORIGIN/img/${path.removePrefix("/page/").substringBefore('.')}.png".encodeToByteArray(), "text/html")
            path == "/cover.jpg" -> answer(request, 200, image(99), "image/jpeg")
            path == "/slow.png" -> {
                Thread.sleep(3_000)
                answer(request, 200, image(1), "image/png")
            }
            path.startsWith("/gate/") -> {
                val now = inGate.incrementAndGet()
                maxInGate.accumulateAndGet(now) { a, b -> maxOf(a, b) }
                try {
                    gate.await(20, TimeUnit.SECONDS)
                } finally {
                    inGate.decrementAndGet()
                }
                answer(request, 200, image(2), "image/png")
            }
            else -> answer(request, 404, ByteArray(0), "text/plain")
        }
    }

    private fun answer(request: Request, code: Int, body: ByteArray, type: String) = Response.Builder()
        .request(request).protocol(Protocol.HTTP_1_1).code(code).message("x")
        .body(body.toResponseBody(type.toMediaType())).build()

    companion object {
        fun image(n: Int) = ByteArray(300_000) { ((it * 31 + n * 7) % 251).toByte() }
    }
}

private class TestImageSource(origin: TestOrigin) : HttpSource() {
    override val name = "Test"
    override val lang = "en"
    override val baseUrl = ORIGIN
    override val supportsLatest = false
    override val client: OkHttpClient = OkHttpClient.Builder().addInterceptor(origin).build()
    override fun headersBuilder(): Headers.Builder = Headers.Builder().add("Referer", REFERER)
    override fun imageUrlParse(response: Response): String = response.body.string()

    override fun popularMangaRequest(page: Int): Request = throw UnsupportedOperationException()
    override fun popularMangaParse(response: Response): MangasPage = throw UnsupportedOperationException()
    override fun searchMangaRequest(page: Int, query: String, filters: FilterList): Request = throw UnsupportedOperationException()
    override fun searchMangaParse(response: Response): MangasPage = throw UnsupportedOperationException()
    override fun latestUpdatesRequest(page: Int): Request = throw UnsupportedOperationException()
    override fun latestUpdatesParse(response: Response): MangasPage = throw UnsupportedOperationException()
    override fun mangaDetailsParse(response: Response): SManga = throw UnsupportedOperationException()
    override fun chapterListParse(response: Response): List<SChapter> = throw UnsupportedOperationException()
    override fun chapterPageParse(response: Response): SChapter = throw UnsupportedOperationException()
    override fun pageListParse(response: Response): List<Page> = throw UnsupportedOperationException()
}

private class Answer(val status: Int, val headers: Map<String, String>, val body: ByteArray)

class ImageServerTest {
    private val origin = TestOrigin()
    private val source = TestImageSource(origin)
    private val key = ImageServer.newKey()
    private val servers = mutableListOf<ImageServer>()

    private fun server(limits: ImageServer.Limits = ImageServer.Limits()): Pair<ImageServer, Int> {
        val s = ImageServer(limits).also { servers += it }
        s.sources = { if (it == source.id) source else null }
        return s to s.start(key, 0)
    }

    @After
    fun tearDown() {
        origin.gate.countDown()
        servers.forEach { it.close() }
    }

    private fun pagePath(n: Int, url: String = "", imageUrl: String? = null, sourceId: Long = source.id): String {
        val token = buildJsonObject {
            put("u", url)
            put("i", imageUrl)
            put("n", n)
            put("c", "chapter")
        }.toString().encodeUtf8().base64Url().trimEnd('=')
        return "/p/$sourceId/$token/$n.png"
    }

    private fun get(port: Int, path: String, hostKey: String? = key, method: String = "GET"): Answer =
        Socket("127.0.0.1", port).use { socket ->
            socket.soTimeout = 30_000
            val head = StringBuilder("$method $path HTTP/1.1\r\nHost: 127.0.0.1:$port\r\n")
            if (hostKey != null) head.append("X-Host-Key: ").append(hostKey).append("\r\n")
            socket.getOutputStream().apply { write(head.append("\r\n").toString().encodeToByteArray()); flush() }
            val all = socket.getInputStream().readBytes()
            val split = (0 until all.size - 3).first { all[it] == '\r'.code.toByte() && all[it + 1] == '\n'.code.toByte() && all[it + 2] == '\r'.code.toByte() && all[it + 3] == '\n'.code.toByte() }
            val lines = all.copyOfRange(0, split).decodeToString().split("\r\n")
            val headers = lines.drop(1).associate { it.substringBefore(':').lowercase() to it.substringAfter(':').trim() }
            Answer(lines[0].split(' ')[1].toInt(), headers, all.copyOfRange(split + 4, all.size))
        }

    @Test
    fun bindsOnlyToLoopback() {
        val (server, port) = server()
        assertEquals("127.0.0.1", server.address?.hostAddress)
        assertTrue(server.address!!.isLoopbackAddress)
        val outside = NetworkInterface.getNetworkInterfaces().toList()
            .filter { it.isUp && !it.isLoopback }
            .flatMap { it.inetAddresses.toList() }
            .firstOrNull { it is Inet4Address }
        if (outside != null) {
            val refused = runCatching { Socket().use { it.connect(InetSocketAddress(outside, port), 2_000) } }.isFailure
            assertTrue("reachable on ${outside.hostAddress}", refused)
        }
    }

    @Test
    fun forbiddenWithoutOrWithWrongKey() {
        val (_, port) = server()
        val path = pagePath(0, imageUrl = "$ORIGIN/img/0.png")
        for (wrong in listOf(null, "", ImageServer.newKey(), key.dropLast(1), key + "0")) {
            val answer = get(port, path, wrong)
            assertEquals("key $wrong", 403, answer.status)
            assertEquals(0, answer.body.size)
            assertEquals("0", answer.headers["content-length"])
        }
        assertEquals(405, get(port, path, method = "POST").status)
        assertEquals(404, get(port, "/x/${source.id}/a/0.png").status)
        assertEquals(404, get(port, "/").status)
    }

    @Test
    fun streamsImageThroughTheSource() {
        val (_, port) = server()
        val direct = get(port, pagePath(3, imageUrl = "$ORIGIN/img/3.png"))
        assertEquals(200, direct.status)
        assertEquals("image/png", direct.headers["content-type"])
        assertEquals("no-store", direct.headers["cache-control"])
        assertArrayEquals(TestOrigin.image(3), direct.body)
        // without imageUrl: getImageUrl first
        val viaPage = get(port, pagePath(4, url = "$ORIGIN/page/4.html"))
        assertEquals(200, viaPage.status)
        assertArrayEquals(TestOrigin.image(4), viaPage.body)
        val token = "$ORIGIN/cover.jpg".encodeUtf8().base64Url()
        val cover = get(port, "/t/${source.id}/$token/cover.jpg")
        assertEquals(200, cover.status)
        assertEquals("image/jpeg", cover.headers["content-type"])
        assertArrayEquals(TestOrigin.image(99), cover.body)
        assertFalse(get(port, pagePath(5, imageUrl = "$ORIGIN/img/5.png"), key.uppercase()).status == 403)
    }

    @Test
    fun timeoutAnswers504() {
        val (_, port) = server(ImageServer.Limits(firstByteMs = 300, totalMs = 600))
        val answer = get(port, pagePath(1, imageUrl = "$ORIGIN/slow.png"))
        assertEquals(504, answer.status)
        assertEquals("timeout", answer.headers["x-host-failure"])
    }

    @Test
    fun sourceFailureAnswers502() {
        val (_, port) = server()
        val answer = get(port, pagePath(1, imageUrl = "$ORIGIN/missing.png"))
        assertEquals(502, answer.status)
        assertEquals("http", answer.headers["x-host-failure"])
        assertTrue(answer.body.decodeToString().contains("\"kind\":\"http\""))
        val notLoaded = get(port, pagePath(1, imageUrl = "$ORIGIN/img/1.png", sourceId = 42))
        assertEquals(409, notLoaded.status)
        assertEquals("not-loaded", notLoaded.headers["x-host-failure"])
    }

    @Test
    fun tooLargeAnswers502() {
        val (_, port) = server(ImageServer.Limits(maxBytes = 1_000))
        val answer = get(port, pagePath(1, imageUrl = "$ORIGIN/img/1.png"))
        assertEquals(502, answer.status)
        assertEquals("too-large", answer.headers["x-host-failure"])
    }

    @Test
    fun atMostFourAtOnceForOneSource() {
        val (server, port) = server()
        val pool = Executors.newFixedThreadPool(6)
        val answers = (0 until 6).map { n -> pool.submit<Answer> { get(port, pagePath(n, imageUrl = "$ORIGIN/gate/$n.png")) } }
        val deadline = System.currentTimeMillis() + 10_000
        while (origin.inGate.get() < 4 && System.currentTimeMillis() < deadline) Thread.sleep(20)
        Thread.sleep(300)
        assertEquals(4, origin.inGate.get())
        assertTrue(server.busy().busy)
        assertEquals(6, server.busy().active)
        origin.gate.countDown()
        answers.forEach { assertEquals(200, it.get(20, TimeUnit.SECONDS).status) }
        pool.shutdown()
        assertEquals(4, origin.maxInGate.get())
        assertEquals(0, server.busy().active)
        assertTrue(server.busy().idleMs in 0 until 60_000)
    }

    @Test
    fun fullQueueAnswers503() {
        val (_, port) = server(ImageServer.Limits(perSource = 1, queueMs = 200))
        val pool = Executors.newSingleThreadExecutor()
        val first = pool.submit<Answer> { get(port, pagePath(0, imageUrl = "$ORIGIN/gate/0.png")) }
        val deadline = System.currentTimeMillis() + 10_000
        while (origin.inGate.get() < 1 && System.currentTimeMillis() < deadline) Thread.sleep(20)
        val second = get(port, pagePath(1, imageUrl = "$ORIGIN/gate/1.png"))
        assertEquals(503, second.status)
        assertEquals("busy", second.headers["x-host-failure"])
        origin.gate.countDown()
        assertEquals(200, first.get(20, TimeUnit.SECONDS).status)
        pool.shutdown()
    }

    @Test
    fun keepsPortUnlessTaken() {
        val (first, port) = server()
        assertFalse(first.busy().busy)
        assertEquals(port, first.start(ImageServer.newKey(), 0))
        val taken = ImageServer().also { servers += it }.start(key, port)
        assertNotEquals(port, taken)
        first.close()
        val again = ImageServer().also { servers += it }
        assertEquals(port, again.start(key, port))
        val answer = again.startCall("{}", port)
        assertEquals(port, answer.port)
        assertEquals(key, answer.key)
    }
}
