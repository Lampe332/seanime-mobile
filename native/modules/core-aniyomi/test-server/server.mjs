// geschrieben nach: Aniyomi-Plan 10.5 Lauf 0.5 (Test-Server, Port 8790, feste Antworten); Node http-Modul
// Test server for the Aniyomi self test (native/src/aniyomi/selftest.ts). Serves the test extension built by
// ../test-extension (gradle testExtensionApk), a tampered copy of it, fixed search hits, a cookie round trip and a
// request that never gets an answer (time limit). Devices and the emulator reach it as http://127.0.0.1:8790 after adb reverse tcp:8790 tcp:8790.
// Manga routes (plan 11.6) for ../test-extension-manga (gradle testExtensionMangaApk): search, chapters (newest first),
// pages, an HTML page per image for imageUrlParse, and PNGs built at start with zlib (plain, XOR 0x5A coded, slow, missing).
// Phase 1 (anime): details, episodes (one without number), videos: /video/protected.mp4 only with header X-Test-Video: 1
// and the cookie testvideo=1 that /search sets (else 403, Range gives 206), /video/subbed.mp4 with a WebVTT track.
// The mp4 is made locally (git-ignored): ffmpeg -f lavfi -i testsrc=size=320x240:rate=24 -f lavfi -i sine=frequency=440
//   -t 10 -c:v libx264 -pix_fmt yuv420p -crf 32 -c:a aac -b:a 48k -movflags +faststart test-server/media/test-video.mp4
// Phase 2 / 11.6 (repos): /repo/<name>/ in the legacy format (index.min.json, repo.json, apk/, icon/) and the store format
// (store.pb.gz: protobuf as StoreDecoder.kt reads it, gzip, signingKey). Names: test (anime + manga, also lib 1.3 and a
// manga APK listed with an anime lib), update (anime v2), badsig (anime signed with another key), flip (fingerprint
// switchable). /repo/control?anime=v1|v2|otherkey&manga=v1|v2&flip=same|changed switches the test repo's anime and
// manga entries and flip.
// Extra APKs: gradle -PtestVariant=v2|otherkey testExtensionApk, -PtestVariant=v2|old|wrongkind testExtensionMangaApk.
// Cloudflare probe (plan 3.2): /search?q=cf answers like a Cloudflare challenge (503, Server: cloudflare, a script sets
// cf_clearance and reloads) until the request carries an issued cf_clearance, then the normal hits; /search?q=cfnever
// answers 403 the same way but never sets the cookie, so the host's CloudflareInterceptor has to give up.
import { createHash, randomBytes } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { createServer } from "node:http"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { deflateSync, gzipSync } from "node:zlib"

const PORT = Number(process.env.TEST_SERVER_PORT ?? 8790)
const PKG = "com.seanime.testextension"
const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "test-extension", "build", "dist")
const apk = readFileSync(join(dist, "test-extension.apk"))
const fingerprint = readFileSync(join(dist, "test-extension.sha256"), "utf8").trim()
if (!/^[0-9a-f]{64}$/.test(fingerprint)) throw new Error(`bad fingerprint file in ${dist}`)

// one flipped byte inside the signed content: the APK signature no longer matches
const tampered = Buffer.from(apk)
const at = Math.floor(tampered.length / 3)
tampered[at] = tampered[at] ^ 0xff

const HITS = ["Test Title One", "Test Title Two", "Test Title Three"]
const hanging = new Set()
const timers = new Set()
const cfIssued = new Set()

// Cloudflare-style challenge as CloudflareInterceptor detects it: 403/503 with Server: cloudflare. The script sets
// cf_clearance synchronously (the interceptor checks the cookie in onPageFinished) and then reloads.
function cfChallenge(req, res, release) {
    const cookie = (req.headers.cookie ?? "").split(";").map(part => part.trim()).find(part => part.startsWith("cf_clearance="))
    if (release && cookie && cfIssued.has(cookie.slice("cf_clearance=".length))) return false
    let script = ""
    if (release) {
        const token = randomBytes(12).toString("hex")
        cfIssued.add(token)
        script = `<script>document.cookie = "cf_clearance=${token}; path=/"; setTimeout(function () { location.reload() }, 1000)</script>`
    }
    send(res, release ? 503 : 403, "text/html; charset=utf-8",
        `<!doctype html><html><head><title>Just a moment...</title></head><body>
<p>Checking your browser.</p>
${script}
</body></html>`,
        { Server: "cloudflare", "Cache-Control": "no-store" })
    return true
}

// test manga extension: optional, so the anime self test runs without it
const mangaDist = join(dirname(fileURLToPath(import.meta.url)), "..", "test-extension-manga", "build", "dist")
const mangaApkPath = join(mangaDist, "test-extension-manga.apk")
const mangaApk = existsSync(mangaApkPath) ? readFileSync(mangaApkPath) : null

// --- PNG 800 x 1200, full colour per page plus the page number as black blocks, built with zlib only
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
})
function crc32(buf) {
    let c = 0xffffffff
    for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(data.length, 0)
    head.write(type, 4, "ascii")
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0)
    return Buffer.concat([head, data, crc])
}
const COLORS = [[220, 60, 60], [60, 160, 80], [60, 90, 210], [230, 180, 40], [150, 70, 190], [40, 180, 190]]
function png(n, width = 800, height = 1200) {
    const [r, g, b] = COLORS[n % COLORS.length]
    const row = 1 + width * 3
    const raw = Buffer.alloc(row * height)
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const block = x >= 50 && y >= 50 && y < 150 && (x - 50) % 150 < 100 && Math.floor((x - 50) / 150) <= n
            const o = y * row + 1 + x * 3
            raw[o] = block ? 0 : r
            raw[o + 1] = block ? 0 : g
            raw[o + 2] = block ? 0 : b
        }
    }
    const ihdr = Buffer.alloc(13)
    ihdr.writeUInt32BE(width, 0)
    ihdr.writeUInt32BE(height, 4)
    ihdr[8] = 8 // bit depth
    ihdr[9] = 2 // RGB
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", ihdr),
        chunk("IDAT", deflateSync(raw)),
        chunk("IEND", Buffer.alloc(0)),
    ])
}
const PAGE_COUNT = 3
const IMAGES = Array.from({ length: PAGE_COUNT }, (_, n) => png(n))
const CODED = IMAGES.map(img => Buffer.from(img.map(byte => byte ^ 0x5a)))
const SHA = Object.fromEntries(IMAGES.map((img, n) => [String(n), createHash("sha256").update(img).digest("hex")]))

const MANGAS = [
    { id: "m1", title: "Test Manga One" },
    { id: "m2", title: "Test Manga Two" },
]
const DAY = 86_400_000
const BASE_DATE = Date.UTC(2026, 0, 1)
function mangaJson(m) {
    return { url: `/manga/${m.id}`, title: m.title, thumbnail: "/manga/img/plain/0.png", description: `Test entry ${m.id}` }
}
// newest first, as sources deliver them; chapter c2 has no number (-1), the host takes it from the name
function chaptersOf(id) {
    return [
        { url: `/manga/chapter/${id}-c3`, name: "Chapter 3", number: 3, date: BASE_DATE + 2 * DAY },
        { url: `/manga/chapter/${id}-c2`, name: "Chapter 2.5 Extra", number: -1, date: BASE_DATE + DAY },
        { url: `/manga/chapter/${id}-c1`, name: "Chapter 1", number: 1, date: BASE_DATE },
    ]
}
function imagePath(mode, n) {
    return mode === "coded" ? `/manga/img/coded/${n}.bin` : `/manga/img/plain/${n}.png`
}
// coded chapter c2: no imageUrl, only the HTML page that imageUrlParse reads
function pagesOf(cid, mode) {
    return Array.from({ length: PAGE_COUNT }, (_, n) =>
        mode === "coded" && cid.endsWith("-c2")
            ? { index: n, url: `/manga/page/${cid}/${n}.html?mode=coded` }
            : { index: n, imageUrl: imagePath(mode, n) })
}

function manga(req, res, url) {
    const path = url.pathname
    const mode = url.searchParams.get("mode") === "coded" ? "coded" : "plain"
    const json = body => send(res, 200, "application/json", JSON.stringify(body))
    let m
    if (path === "/manga/search") {
        const q = (url.searchParams.get("q") ?? "").trim().toLowerCase()
        const hits = MANGAS.filter(x => q === "" || x.title.toLowerCase().includes(q)).map(mangaJson)
        return json({ mangas: hits, hasNextPage: false })
    }
    if ((m = /^\/manga\/(m\d+)$/.exec(path))) {
        const found = MANGAS.find(x => x.id === m[1])
        return found ? json(mangaJson(found)) : send(res, 404, "text/plain", "no manga")
    }
    if ((m = /^\/manga\/(m\d+)\/chapters$/.exec(path))) {
        return MANGAS.some(x => x.id === m[1]) ? json(chaptersOf(m[1])) : send(res, 404, "text/plain", "no manga")
    }
    if ((m = /^\/manga\/chapter\/(m\d+-c\d+)\/pages$/.exec(path))) return json(pagesOf(m[1], mode))
    if ((m = /^\/manga\/page\/(m\d+-c\d+)\/(\d+)\.html$/.exec(path))) {
        const n = Number(m[2])
        if (n >= PAGE_COUNT) return send(res, 404, "text/plain", "no page")
        return send(res, 200, "text/html; charset=utf-8",
            `<!doctype html><html><body><img id="page" src="${imagePath(mode, n)}"></body></html>`)
    }
    if (path === "/manga/img/sha") return json(SHA)
    if ((m = /^\/manga\/img\/(plain|coded|slow|missing)\/(\d+)\.(png|bin)$/.exec(path))) {
        const [, kind, num, ext] = m
        const n = Number(num)
        if (kind === "missing" || n >= PAGE_COUNT || (ext === "bin") !== (kind === "coded")) {
            return send(res, 404, "text/plain", "no image")
        }
        if (kind === "coded") {
            if (req.headers["x-test-page"] !== "1") return send(res, 403, "text/plain", "forbidden")
            return send(res, 200, "application/octet-stream", CODED[n])
        }
        if (kind === "slow") {
            hanging.add(res)
            const timer = setTimeout(() => {
                timers.delete(timer)
                hanging.delete(res)
                if (!res.destroyed) send(res, 200, "image/png", IMAGES[n])
            }, 70_000)
            timers.add(timer)
            res.on("close", () => { clearTimeout(timer); timers.delete(timer); hanging.delete(res) })
            return
        }
        return send(res, 200, "image/png", IMAGES[n])
    }
    return send(res, 404, "text/plain", "not found")
}

// ---- Phase 1: anime details, episodes, videos
const here = dirname(fileURLToPath(import.meta.url))
const videoPath = join(here, "media", "test-video.mp4")
const VIDEO_COOKIE = "testvideo=1"
const VTT = "WEBVTT\n\n00:00:00.500 --> 00:00:04.000\nTest subtitle one\n\n00:00:04.500 --> 00:00:09.500\nTest subtitle two\n"
const ANIME_DESC = ["First test entry", "Second test entry", "Third test entry"]

function hasCookie(req, pair) {
    return (req.headers.cookie ?? "").split(";").some(part => part.trim() === pair)
}

// whole file (200) or one byte range (206), as players ask for it
function sendVideo(req, res, body) {
    const base = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes" }
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "")
    const size = body.length
    if (!range || (range[1] === "" && range[2] === "")) {
        res.writeHead(200, { ...base, "Content-Length": size })
        return res.end(req.method === "HEAD" ? undefined : body)
    }
    const start = range[1] === "" ? Math.max(0, size - Number(range[2])) : Number(range[1])
    const end = range[1] === "" || range[2] === "" ? size - 1 : Math.min(Number(range[2]), size - 1)
    if (start >= size || start > end) {
        res.writeHead(416, { "Content-Range": `bytes */${size}` })
        return res.end()
    }
    res.writeHead(206, { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 })
    res.end(req.method === "HEAD" ? undefined : body.subarray(start, end + 1))
}

function anime(req, res, url) {
    const path = url.pathname
    const html = body => send(res, 200, "text/html; charset=utf-8", `<!doctype html><html><body>\n${body}\n</body></html>`)
    let m
    if ((m = /^\/anime\/([1-3])$/.exec(path))) {
        const n = Number(m[1])
        return html(`<h1>${HITS[n - 1]}</h1>\n<p class="description">${ANIME_DESC[n - 1]}</p>`)
    }
    if ((m = /^\/anime\/([1-3])\/episodes$/.exec(path))) {
        // newest first; the special has no number
        const id = m[1]
        return html([
            `<a class="episode" href="/episode/${id}-sp" data-date="${BASE_DATE + 2 * DAY}">Special</a>`,
            `<a class="episode" href="/episode/${id}-e2" data-num="2" data-date="${BASE_DATE + DAY}">Episode 2</a>`,
            `<a class="episode" href="/episode/${id}-e1" data-num="1" data-date="${BASE_DATE}">Episode 1</a>`,
        ].join("\n"))
    }
    if (/^\/episode\/[1-3]-(e1|e2|sp)\/videos$/.test(path)) {
        return html([
            `<video data-quality="Protected 720p" src="/video/protected.mp4"></video>`,
            `<video data-quality="Subtitled 480p" src="/video/subbed.mp4"><track kind="subtitles" label="English" src="/video/sub-en.vtt"></video>`,
        ].join("\n"))
    }
    if (path === "/video/sub-en.vtt") return send(res, 200, "text/vtt; charset=utf-8", VTT)
    if (path === "/video/protected.mp4" || path === "/video/subbed.mp4") {
        if (path === "/video/protected.mp4" && (req.headers["x-test-video"] !== "1" || !hasCookie(req, VIDEO_COOKIE))) {
            return send(res, 403, "text/plain", "forbidden: header X-Test-Video and cookie testvideo needed")
        }
        if (!existsSync(videoPath)) return send(res, 404, "text/plain", "test-server/media/test-video.mp4 missing (see ffmpeg line at the top)")
        return sendVideo(req, res, readFileSync(videoPath))
    }
    return send(res, 404, "text/plain", "not found")
}

// ---- Phase 2 / 11.6: test repos in the legacy and the store format
const mangaPkg = "com.seanime.testext.manga"
const APK_PATHS = {
    "test-extension.apk": join(dist, "test-extension.apk"),
    "test-extension-v2.apk": join(dist, "test-extension-v2.apk"),
    "test-extension-otherkey.apk": join(dist, "test-extension-otherkey.apk"),
    "test-extension-manga.apk": join(mangaDist, "test-extension-manga.apk"),
    "test-extension-manga-v2.apk": join(mangaDist, "test-extension-manga-v2.apk"),
    "test-extension-manga-old.apk": join(mangaDist, "test-extension-manga-old.apk"),
    "test-extension-manga-wrongkind.apk": join(mangaDist, "test-extension-manga-wrongkind.apk"),
}
const otherKeyFile = join(dist, "test-extension-otherkey.sha256")
// the second key's fingerprint, or a fixed stand-in when the otherkey build is missing
const changedFingerprint = existsSync(otherKeyFile)
    ? readFileSync(otherKeyFile, "utf8").trim()
    : createHash("sha256").update("seanime-test-changed-key").digest("hex")
const state = { anime: "v1", manga: "v1", flip: "same" }

// source id as Aniyomi computes it: md5("name/lang/versionId"), first 8 bytes, sign bit cleared
function sourceId(name, lang, versionId = 1) {
    const d = createHash("md5").update(`${name.toLowerCase()}/${lang}/${versionId}`).digest()
    return (d.readBigUInt64BE(0) & 0x7fffffffffffffffn).toString()
}
const ANIME_SOURCES = [{ name: "Seanime Test Source", lang: "en" }]
const MANGA_SOURCES = [{ name: "Test Plain", lang: "en" }, { name: "Test Coded", lang: "en" }]
const ANIME_BUILDS = {
    v1: { code: 1, apk: "test-extension.apk" },
    v2: { code: 2, apk: "test-extension-v2.apk" },
    otherkey: { code: 3, apk: "test-extension-otherkey.apk" },
}
function animeEntry(build) {
    const { code, apk } = ANIME_BUILDS[build]
    return { name: "Seanime Test Extension", pkg: PKG, apk, code, version: `14.${code}`, lib: "14", sources: ANIME_SOURCES }
}
const MANGA_MAIN = { name: "Seanime Test Manga Extension", pkg: mangaPkg, apk: "test-extension-manga.apk", code: 1, version: "1.5.1", lib: "1.5", sources: MANGA_SOURCES }
const MANGA_BUILDS = { v1: MANGA_MAIN, v2: { ...MANGA_MAIN, apk: "test-extension-manga-v2.apk", code: 2, version: "1.5.2" } }
const MANGA_OLD = { ...MANGA_MAIN, name: "Seanime Test Manga Old", pkg: `${mangaPkg}.old`, apk: "test-extension-manga-old.apk", version: "1.3.0", lib: "1.3" }
// a manga APK whose entry claims an anime lib: the kind from inspect does not match the listing
const MANGA_WRONG = { ...MANGA_MAIN, name: "Seanime Test Manga Wrong Kind", pkg: `${mangaPkg}.wrongkind`, apk: "test-extension-manga-wrongkind.apk", version: "14.1", lib: "14" }

function repoEntries(name) {
    switch (name) {
        case "test": return [animeEntry(state.anime), MANGA_BUILDS[state.manga], MANGA_OLD, MANGA_WRONG]
        case "update": return [animeEntry("v2"), MANGA_MAIN]
        case "badsig": return [animeEntry("otherkey")]
        case "flip": return [animeEntry("v1")]
        default: return null
    }
}
const repoFingerprint = name => (name === "flip" && state.flip === "changed" ? changedFingerprint : fingerprint)
const repoName = name => `Seanime Test Repo ${name}`
const WEBSITE = "http://127.0.0.1:8790"

function legacyList(name) {
    const list = repoEntries(name).map(e => ({
        name: `Aniyomi: ${e.name}`, pkg: e.pkg, apk: e.apk, lang: "en", code: e.code, version: e.version, nsfw: 0,
        sources: e.sources.map(s => ({ name: s.name, lang: s.lang, id: sourceId(s.name, s.lang), baseUrl: WEBSITE })),
    }))
    // ids are 64-bit numbers in the real lists
    return JSON.stringify(list).replace(/"id":"(\d+)"/g, '"id":$1')
}

// protobuf writer for the store message of StoreDecoder.kt
function varint(value) {
    let n = BigInt(value)
    const out = []
    do {
        let b = Number(n & 0x7fn)
        n >>= 7n
        if (n) b |= 0x80
        out.push(b)
    } while (n)
    return Buffer.from(out)
}
const pbKey = (field, wire) => varint((field << 3) | wire)
const pbInt = (field, value) => Buffer.concat([pbKey(field, 0), varint(value)])
const pbBytes = (field, buf) => Buffer.concat([pbKey(field, 2), varint(buf.length), buf])
const pbStr = (field, text) => pbBytes(field, Buffer.from(text, "utf8"))

function storeBytes(name) {
    const extensions = repoEntries(name).map(e => pbBytes(1, Buffer.concat([
        pbStr(1, e.name),
        pbStr(2, e.pkg),
        pbBytes(3, Buffer.concat([pbStr(1, `/repo/${name}/apk/${e.apk}`), pbStr(2, `/repo/${name}/icon/${e.pkg}.png`)])),
        pbStr(4, e.lib),
        pbInt(5, e.code),
        pbStr(6, e.version),
        pbInt(7, 1), // SAFE
        ...e.sources.map(s => pbBytes(9, Buffer.concat([pbInt(1, sourceId(s.name, s.lang)), pbStr(2, s.name), pbStr(3, s.lang)]))),
    ])))
    const store = Buffer.concat([
        pbStr(1, repoName(name)),
        pbStr(2, "TEST"),
        pbStr(3, repoFingerprint(name)),
        pbBytes(4, pbStr(1, WEBSITE)),
        pbBytes(101, Buffer.concat(extensions)),
    ])
    return gzipSync(store)
}
const ICON = png(1, 64, 64)

function repo(req, res, url) {
    const path = url.pathname
    if (path === "/repo/control") {
        const anime = url.searchParams.get("anime")
        const manga = url.searchParams.get("manga")
        const flip = url.searchParams.get("flip")
        if (anime !== null && !(anime in ANIME_BUILDS)) return send(res, 400, "text/plain", "anime must be v1, v2 or otherkey")
        if (manga !== null && !(manga in MANGA_BUILDS)) return send(res, 400, "text/plain", "manga must be v1 or v2")
        if (flip !== null && flip !== "same" && flip !== "changed") return send(res, 400, "text/plain", "flip must be same or changed")
        if (anime !== null) state.anime = anime
        if (manga !== null) state.manga = manga
        if (flip !== null) state.flip = flip
        return send(res, 200, "application/json", JSON.stringify({ ...state, flipFingerprint: repoFingerprint("flip") }))
    }
    const m = /^\/repo\/([a-z]+)\/(.+)$/.exec(path)
    if (!m || !repoEntries(m[1])) return send(res, 404, "text/plain", "no repo")
    const [, name, rest] = m
    if (rest === "index.min.json") return send(res, 200, "application/json", legacyList(name))
    if (rest === "repo.json") {
        return send(res, 200, "application/json", JSON.stringify({
            meta: { name: repoName(name), shortName: `test-${name}`, website: WEBSITE, signingKeyFingerprint: repoFingerprint(name) },
        }))
    }
    if (rest === "store.pb.gz") return send(res, 200, "application/octet-stream", storeBytes(name))
    let f
    if ((f = /^apk\/([A-Za-z0-9_.-]+\.apk)$/.exec(rest)) && repoEntries(name).some(e => e.apk === f[1])) {
        const file = APK_PATHS[f[1]]
        if (!existsSync(file)) return send(res, 404, "text/plain", `${f[1]} not built`)
        return send(res, 200, "application/vnd.android.package-archive", readFileSync(file))
    }
    if ((f = /^icon\/([A-Za-z0-9_.]+)\.png$/.exec(rest)) && repoEntries(name).some(e => e.pkg === f[1])) {
        return send(res, 200, "image/png", ICON)
    }
    return send(res, 404, "text/plain", "not found")
}

function send(res, status, type, body, headers = {}) {
    res.writeHead(status, { "Content-Type": type, "Content-Length": Buffer.byteLength(body), ...headers })
    res.end(body)
}

const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`)
    console.log(`${req.method} ${url.pathname}${url.search}`)
    if (url.pathname.startsWith("/manga/")) return manga(req, res, url)
    if (url.pathname.startsWith("/repo/")) return repo(req, res, url)
    if (/^\/(anime|episode|video)\//.test(url.pathname)) return anime(req, res, url)
    switch (url.pathname) {
        case "/ext/repo.json":
            return send(res, 200, "application/json", JSON.stringify({ pkg: PKG, fingerprint, apk: "test-extension.apk" }))
        case "/ext/test-extension.apk":
            return send(res, 200, "application/vnd.android.package-archive", apk)
        case "/ext/test-extension-manga.apk":
            if (!mangaApk) return send(res, 404, "text/plain", "test-extension-manga not built")
            return send(res, 200, "application/vnd.android.package-archive", mangaApk)
        case "/ext/test-extension-tampered.apk":
            return send(res, 200, "application/vnd.android.package-archive", tampered)
        case "/search": {
            if (url.searchParams.get("q") === "hang") {
                // never answered: the host's time limit has to end the call
                hanging.add(res)
                res.on("close", () => hanging.delete(res))
                return
            }
            const q = url.searchParams.get("q")
            if ((q === "cf" || q === "cfnever") && cfChallenge(req, res, q === "cf")) return
            const items = HITS.map((title, i) => `<a class="item" href="/anime/${i + 1}">${title}</a>`).join("\n")
            // the protected test video needs this cookie (through the host's cookie jar)
            return send(res, 200, "text/html; charset=utf-8", `<!doctype html><html><body>\n${items}\n</body></html>`,
                { "Set-Cookie": `${VIDEO_COOKIE}; Path=/` })
        }
        case "/cookie/set":
            return send(res, 200, "text/plain", "set", { "Set-Cookie": "selftest=1; Path=/" })
        case "/cookie/check": {
            const cookie = (req.headers.cookie ?? "").split(";").map(part => part.trim()).find(part => part === "selftest=1")
            return send(res, 200, "text/plain", cookie ?? "none")
        }
        default:
            return send(res, 404, "text/plain", "not found")
    }
})

server.listen(PORT, "0.0.0.0", () => console.log(`test server on :${PORT}, fingerprint ${fingerprint}`))

function stop() {
    for (const timer of timers) clearTimeout(timer)
    for (const res of hanging) res.destroy()
    server.close(() => process.exit(0))
}
process.on("SIGINT", stop)
process.on("SIGTERM", stop)
