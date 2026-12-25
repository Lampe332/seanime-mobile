import { normalizeAniSkipData } from "@/main/_features/video-core/_lib/aniskip.utils"
import { useQuery } from "@tanstack/react-query"

// Types after the AniSkip API (lexesjan/typescript-aniskip-extension)
type AniSkipTime = {
    interval: { startTime: number, endTime: number }
    skipType: "op" | "ed" | "mixed-op" | "mixed-ed" | "recap"
    skipId: string
    episodeLength: number
}

async function fetchSkipTimes(malId: number, episode: number) {
    const answer = await fetch(`https://api.aniskip.com/v2/skip-times/${malId}/${episode}?types[]=ed&types[]=mixed-ed&types[]=mixed-op&types[]=op&types[]=recap&episodeLength=`)
    const { found, results } = await answer.json() as { found: boolean, results?: AniSkipTime[] }
    const first = (type: AniSkipTime["skipType"]) => (found && results?.find(time => time.skipType === type)) || null
    return normalizeAniSkipData({ op: first("op"), ed: first("ed") })
}

/** Where AniSkip's users say the opening and the ending of an episode are */
export function useSkipData(mediaMalId: number | null | undefined, episodeNumber: number | null | undefined = -1) {
    return useQuery({
        queryKey: ["skip-data", mediaMalId, episodeNumber],
        queryFn: () => fetchSkipTimes(mediaMalId!, episodeNumber!),
        enabled: !!mediaMalId && episodeNumber !== -1,
        refetchOnWindowFocus: false,
    })
}
