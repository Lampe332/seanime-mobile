// geschrieben nach: Aniyomi-Plan 10.5 Lauf 0.5 (Test-Server, Port 8790, feste Antworten); Node http-Modul
// Test server for the Aniyomi self test (native/src/aniyomi/selftest.ts). Serves the test extension built by
// ../test-extension (gradle testExtensionApk), a tampered copy of it, fixed search hits, a cookie round trip and a
// request that never gets an answer (time limit). The emulator reaches it as http://10.0.2.2:8790.
// Manga routes (plan 11.6) for ../test-extension-manga (gradle testExtensionMangaApk): search, chapters (newest first),
// pages, an HTML page per image for imageUrlParse, and PNGs built at start with zlib (plain, XOR 0x5A coded, slow, missing).
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { createServer } from "node:http"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { deflateSync } from "node:zlib"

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

function send(res, status, type, body, headers = {}) {
    res.writeHead(status, { "Content-Type": type, "Content-Length": Buffer.byteLength(body), ...headers })
    res.end(body)
}

const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`)
    console.log(`${req.method} ${url.pathname}${url.search}`)
    if (url.pathname.startsWith("/manga/")) return manga(req, res, url)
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
            const items = HITS.map((title, i) => `<a class="item" href="/anime/${i + 1}">${title}</a>`).join("\n")
            return send(res, 200, "text/html; charset=utf-8", `<!doctype html><html><body>\n${items}\n</body></html>`)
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
