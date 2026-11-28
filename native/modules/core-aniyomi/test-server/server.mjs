// geschrieben nach: Aniyomi-Plan 10.5 Lauf 0.5 (Test-Server, Port 8790, feste Antworten); Node http-Modul
// Test server for the Aniyomi self test (native/src/aniyomi/selftest.ts). Serves the test extension built by
// ../test-extension (gradle testExtensionApk), a tampered copy of it, fixed search hits, a cookie round trip and a
// request that never gets an answer (time limit). The emulator reaches it as http://10.0.2.2:8790.
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const PORT = 8790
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

function send(res, status, type, body, headers = {}) {
    res.writeHead(status, { "Content-Type": type, "Content-Length": Buffer.byteLength(body), ...headers })
    res.end(body)
}

const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`)
    console.log(`${req.method} ${url.pathname}${url.search}`)
    switch (url.pathname) {
        case "/ext/repo.json":
            return send(res, 200, "application/json", JSON.stringify({ pkg: PKG, fingerprint, apk: "test-extension.apk" }))
        case "/ext/test-extension.apk":
            return send(res, 200, "application/vnd.android.package-archive", apk)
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
    for (const res of hanging) res.destroy()
    server.close(() => process.exit(0))
}
process.on("SIGINT", stop)
process.on("SIGTERM", stop)
