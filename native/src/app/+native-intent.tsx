import { redirectAppLink } from "@/lib/nav/app-links-handler"

/**
 * Expo Router hands every incoming system link here first: widget rows and launcher shortcuts (seanime-native://…),
 * the old app's seanime:// links and AniList/MyAnimeList anime pages ("Open with Seanime") become app paths
 * (lib/nav/app-links.ts).
 */
export function redirectSystemPath({ path, initial }: { path: string, initial: boolean }) {
    return redirectAppLink(path, initial)
}
