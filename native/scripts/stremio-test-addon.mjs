// Local Stremio test addon for the emulator check (plan §7). Node http only, no dependency, nothing from the network.
// Usage: node scripts/stremio-test-addon.mjs <video.mp4> [<hls folder with index.m3u8>]
// Routes: /<any>/manifest.json, /<any>/stream/<type>/<id>.json; /slow/ answers after 40 s, /broken/ gives no JSON,
// /empty/ gives { streams: [] }. Media: /media/video.mp4 (Range), /media/hls/<file>.
import { createReadStream, existsSync, statSync } from "node:fs"
import { createServer } from "node:http"
import { basename, join } from "node:path"

const PORT = 7071
const video = process.argv[2]
const hlsDir = process.argv[3]
if (!video || !existsSync(video)) {
    console.error("usage: node scripts/stremio-test-addon.mjs <video.mp4> [<hls folder>]")
    process.exit(1)
}

const manifest = {
    id: "local.test.streams",
    version: "1.0.0",
    name: "Local Test Addon",
    description: "Fixed test streams",
    types: ["series", "movie"],
    catalogs: [],
    resources: [{ name: "stream", types: ["series", "movie"], idPrefixes: ["anilist:", "kitsu:"] }],
}

function streamsFor(origin) {
    return [
        { name: "Test", title: "MP4 720p", url: `${origin}/media/video.mp4` },
        { name: "Test", title: "HLS 360p", url: `${origin}/media/hls/index.m3u8` },
        { name: "Test", title: "Torrent 1080p", infoHash: "0123456789abcdef0123456789abcdef01234567", fileIdx: 0 },
        { name: "Test", title: "Trailer", ytId: "aaaaaaaaaaa" },
    ]
}

function sendJson(res, status, body) {
    res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*" })
    res.end(JSON.stringify(body))
}

function sendFile(req, res, file, type) {
    const size = statSync(file).size
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "")
    if (range) {
        const start = range[1] === "" ? Math.max(0, size - Number(range[2])) : Number(range[1])
        const end = range[1] !== "" && range[2] !== "" ? Math.min(Number(range[2]), size - 1) : size - 1
        if (start >= size || start > end) {
            res.writeHead(416, { "content-range": `bytes */${size}` })
            return res.end()
        }
        res.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${size}` })
        return req.method === "HEAD" ? res.end() : createReadStream(file, { start, end }).pipe(res)
    }
    res.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": size })
    return req.method === "HEAD" ? res.end() : createReadStream(file).pipe(res)
}

const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname)
    const parts = path.split("/").filter(Boolean)
    const origin = `http://${req.headers.host}`
    console.log(`${req.method} /${parts[0] === "media" ? path.slice(1) : "<prefix>/" + parts.slice(1).join("/")}`)

    if (parts[0] === "media") {
        if (parts[1] === "video.mp4") return sendFile(req, res, video, "video/mp4")
        if (parts[1] === "hls" && hlsDir && parts[2] && parts[2] === basename(parts[2])) {
            const file = join(hlsDir, parts[2])
            if (existsSync(file)) return sendFile(req, res, file, file.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t")
        }
        return sendJson(res, 404, { error: "not found" })
    }
    const prefix = parts[0]
    if (parts[1] === "manifest.json") {
        const special = ["slow", "broken", "empty"].includes(prefix)
        return sendJson(res, 200, special ? { ...manifest, id: `${manifest.id}.${prefix}`, name: `${manifest.name} (${prefix})` } : manifest)
    }
    if (parts[1] === "stream" && parts.length === 4 && parts[3].endsWith(".json")) {
        if (prefix === "slow") return void setTimeout(() => sendJson(res, 200, { streams: streamsFor(origin) }), 40_000)
        if (prefix === "broken") {
            res.writeHead(200, { "content-type": "text/html" })
            return res.end("<html>broken</html>")
        }
        if (prefix === "empty") return sendJson(res, 200, { streams: [] })
        return sendJson(res, 200, { streams: streamsFor(origin) })
    }
    return sendJson(res, 404, { error: "not found" })
})

server.listen(PORT, () => console.log(`stremio test addon on port ${PORT}`))
