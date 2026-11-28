// geschrieben nach: api/hooks/mediaserver.hooks.ts; die Route ist core/skip/introdb.ts

import { useServerQuery } from "@/api/client/requests"
import { atomWithStorage } from "@/lib/storage"

/*
 * Skip times of introdb.app for the player, used when the file has no chapters (player-screen.tsx). The route is the
 * app's own, so it has its own list here instead of the generated endpoints.ts (core.test.ts reads both).
 */

export const INTRODB_ENDPOINTS = {
    GetIntroDbSkip: { key: "SKIP-get-introdb", methods: ["GET"] as const, endpoint: "/api/v1/skip/introdb" },
}

export type IntroDbPart = { start: number, end: number }
export type IntroDbSkip = { intro: IntroDbPart | null, recap: IntroDbPart | null, outro: IntroDbPart | null }

/** "Skip times from IntroDB" (settings, Playback): on by default, only on this device */
export const vc_introDbSkipAtom = atomWithStorage<boolean>("sea-video-core-introdb-skip", true)

/** The skip times of introdb.app for the episode; null or undefined when there are none. Never shows an error. */
export function useIntroDbSkip(mediaId: number | null | undefined, episode: number | null | undefined, enabled: boolean) {
    const E = INTRODB_ENDPOINTS.GetIntroDbSkip
    const ready = enabled && !!mediaId && typeof episode === "number" && episode > 0
    return useServerQuery<IntroDbSkip | null, { mediaId: number, episode: number }>({
        endpoint: E.endpoint,
        method: E.methods[0],
        params: { mediaId: mediaId ?? 0, episode: episode ?? 0 },
        queryKey: [E.key, mediaId, episode],
        enabled: ready,
        muteError: true,
        retry: false,
        refetchOnWindowFocus: false,
    })
}
