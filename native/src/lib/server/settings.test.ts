import { expect, it } from "vitest"
import { getDefaultIinaSocket, getDefaultMpvSocket, getDefaultSettings, gettingStartedSchema } from "./settings"

const required = { defaultPlayer: "mpv", mediaPlayerHost: "h", vlcPort: 1, mpcPort: 2, qbittorrentPort: 3 }

it("fills the first start's fields and drops unknown ones", () => {
    const data = gettingStartedSchema.parse({ ...required, autoScan: true })
    expect(data).toMatchObject({ enableManga: true, enableOnlinestream: false, defaultTorrentClient: "qbittorrent", transmissionPort: 9091, debridProvider: "none" })
    expect(data).not.toHaveProperty("autoScan")
    expect(gettingStartedSchema.safeParse({}).success).toBe(false)
    expect(getDefaultSettings(data)).toMatchObject({ mediaPlayer: { host: "h", vlcPort: 1 }, torrent: { seanimePort: 50007 }, discord: { richPresenceUseMediaTitleStatus: true } })
})

it("knows the players' sockets", () => {
    expect(getDefaultMpvSocket("windows")).toBe(String.raw`\\.\pipe\mpv_ipc`)
    expect(getDefaultMpvSocket("android")).toBe("/tmp/mpv_socket")
    expect(getDefaultIinaSocket("windows")).toBe("/tmp/iina_socket")
})
