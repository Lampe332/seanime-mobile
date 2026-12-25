import { toast } from "@/components/ui/toast/toast-store"
import { logger } from "@/lib/helpers/debug"
import { withoutTokens } from "@/lib/helpers/log-safe"
import { withoutServerError } from "@/lib/server/without-server"

const log = logger("EXTERNAL PLAYER LINK")

const withoutReservedCharacters = (title: string) => title.replace(/[\\/:*?"<>|]/g, "")

/** In an intent these two begin a new field ("…;package=other"); Android decodes the values again */
const asIntentValue = (value: string) => value.replaceAll(";", "%3B").replaceAll("#", "%23")

/** The link that opens a stream in another player, filled in from the user's template ("vlc://{url}") */
export class ExternalPlayerLink {
    private url = ""
    private subtitleUrls: string[] = []
    private episodeNumber: number | undefined
    private mediaTitle = ""

    constructor(private readonly playerLink: string) {}

    setUrl(url: string) {
        this.url = url
    }

    setSubtitleUrls(urls: string[]) {
        this.subtitleUrls = urls
    }

    setEpisodeNumber(ep: number | undefined) {
        this.episodeNumber = ep
    }

    setMediaTitle(title: string | undefined) {
        this.mediaTitle = title ?? ""
    }

    /** A stream of the server: there is none, so this only says so */
    to({ endpoint }: { endpoint: string }) {
        toast.error(withoutServerError(endpoint.split("?")[0]).message)
    }

    getFullUrl(): string {
        const template = this.playerLink
        const address = template.includes("?") ? encodeURIComponent : (url: string) => url
        const value = template.startsWith("intent://") ? asIntentValue : (text: string) => text

        log.info("Sending URL to external player", withoutTokens(this.url))

        const title = this.mediaTitle
        const formattedTitle = this.episodeNumber !== undefined && title ? `Episode ${this.episodeNumber} - ${title}` : title
        const subtitles = this.subtitleUrls.map(url => value(address(url)))
        const once: Record<string, string> = {
            mediaTitle: value(withoutReservedCharacters(title)),
            formattedTitle: value(withoutReservedCharacters(formattedTitle)),
            episodeNumber: String(this.episodeNumber ?? ""),
            mime: "video/webm",
        }

        // functions as replacement: a "$&" in a title is text
        let link = template
            .replaceAll("{subtitleUrls}", () => subtitles.join(","))
            .replaceAll("{subtitleUrl}", () => subtitles[0] ?? "")
        for (const [name, text] of Object.entries(once)) link = link.replace(`{${name}}`, () => text)
        log.info("Formatted external player link", withoutTokens(link))

        // last, so nothing inside the address is taken for a placeholder
        return link
            .replace("{url}", () => address(this.url))
            .replace(/^intent:\/\/https?:\/\//, "intent://")
    }
}
