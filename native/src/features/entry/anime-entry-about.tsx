import type { AnilistAnimeDetails, AnimeEntry } from "@/api/types"
import { openInAppBrowser } from "@/lib/helpers/browser"
import { isCustomSource } from "@/lib/server/utils"
import { EntryCredits } from "@/features/entry/entry-credits"
import type { TagInput } from "@/features/entry/logic/entry-credits"
import { isTvmazeId } from "@/core/tvmaze/tvmaze"
import { EntryAboutLinks } from "@/features/media/entry-about-links"
import { View } from "react-native"
import { EntryAboutText } from "@/features/media/entry-about-text"

export function AboutAnime({ entry, title, details, more }: { entry: AnimeEntry, title: string, details?: AnilistAnimeDetails, more?: boolean }) {
    const media = entry.media!
    return <View>
        <EntryAboutText title={title} english={media.title?.english} romaji={media.title?.romaji} description={media.description} titlesOnly={more} />
        {/* no score here: studio, genres and ranking badges sit under the title (EntryFacts) */}
        <EntryCredits kind="anime" staff={details?.staff?.edges} tags={(details as (typeof details & { tags?: TagInput[] | null }))?.tags} />
        <EntryAboutLinks onOpen={openInAppBrowser}
            anilistUrl={isCustomSource(entry.mediaId) || isTvmazeId(entry.mediaId) ? undefined : `https://anilist.co/anime/${entry.mediaId}`}
            trailerUrl={media.trailer?.id && media.trailer.site === "youtube" ? `https://www.youtube.com/watch?v=${media.trailer.id}` : undefined} />
    </View>
}
