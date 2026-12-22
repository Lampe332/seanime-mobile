import { offlineFailureText } from "@/api/hooks/mobile_offline.helpers"
import { useMobileOfflineAction } from "@/api/hooks/mobile_offline.hooks"
import { TextAction } from "@/components/shared/phone-kit"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { cn } from "@/components/ui/core/styling"
import { useTr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { useThemeColors } from "@/lib/theme/appearance"
import { audioLabel, collapsedEpisodes, downloadPercent, showsProgress, stateLabel } from "@/main/android-downloads/_lib/offline-library"
import { useOfflineEpisodes, usePlayOffline } from "@/main/android-downloads/_lib/use-offline"
import { Artwork, PlayMark } from "@/main/android-downloads/_screens/downloads-parts"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Pause from "lucide-react-native/icons/pause"
import React from "react"
import { Pressable, View } from "react-native"

const SHORT_LIST = 5

/*
 * "On this device" (web phone-downloaded-episodes.tsx + .css): the episodes of this anime the Go server saved on the
 * phone (not part of the library scan), above the library episodes. A saved one plays offline in the app's player,
 * a failed one is retried by a tap, "Manage" opens the anime
 * in Downloads. Five episodes from the next one on, the rest behind "Show all". Hidden while nothing is saved or queued.
 */
export function PhoneDownloadedEpisodes({ mediaId }: { mediaId: number }) {
    const colors = useThemeColors()
    const t = useTr()
    const router = useRouter()
    const episodes = useOfflineEpisodes(mediaId)
    const play = usePlayOffline()
    const { mutate: runAction } = useMobileOfflineAction()
    const [showAll, setShowAll] = React.useState(false)
    if (!episodes.length) return null
    return <View className="gap-3">
        <View className="flex-row items-center justify-between gap-3">
            <SectionTitle>{t("On this device", "Auf diesem Gerät")}</SectionTitle>
            <Pressable accessibilityRole="button" onPress={() => router.push(`/android-downloads?anime=${encodeURIComponent(`media-${mediaId}`)}`)}
                className="-mr-1 min-h-12 flex-row items-center gap-1 px-1 active:opacity-70">
                <Text className="text-[15px] text-sm-accent">{t("Manage", "Verwalten")}</Text>
                <ChevronRight size={18} color={colors.smAccent} />
            </Pressable>
        </View>
        <View className="gap-0.5 overflow-hidden rounded-surface bg-sm-surface">
            {(showAll ? episodes : collapsedEpisodes(episodes, SHORT_LIST)).map(episode => {
                const label = t(`Episode ${episode.episode}`, `Folge ${episode.episode}`)
                const failed = episode.status === "failed"
                return <Pressable key={episode.id} accessibilityRole="button" disabled={!episode.ready && !failed}
                    onPress={() => failed ? runAction({ id: episode.id, action: "retry" }) : play(episode)}
                    accessibilityLabel={episode.ready ? t(`Play episode ${episode.episode} offline`, `Folge ${episode.episode} offline abspielen`)
                        : failed ? t(`Try episode ${episode.episode} again`, `Folge ${episode.episode} erneut versuchen`) : label}
                    className="min-h-[72px] flex-row items-center gap-3.5 bg-sm-surface-raised px-3 py-2.5 active:bg-sm-surface-control">
                    <View className="aspect-video w-28 overflow-hidden rounded-surface-sm">
                        <Artwork asset={episode.episodeImageAsset || episode.bannerAsset} url={episode.episodeImageUrl || episode.bannerUrl} className="absolute inset-0" iconSize={20} />
                        {episode.ready && <PlayMark size={36} />}
                    </View>
                    <View className="min-w-0 flex-1 gap-0.5">
                        {!!episode.episodeTitle && <Text className="text-[13px] text-sm-text-subtle">{label}</Text>}
                        <Text className="text-[15px] font-semibold leading-5">{episode.episodeTitle || label}</Text>
                        <View className="flex-row items-center gap-1">
                            {episode.status === "paused" && <Pause size={13} color={colors.smTextMuted} />}
                            <Text className={cn("text-[13px]", episode.ready ? "text-sm-accent" : failed ? "text-sm-danger" : "text-sm-text-muted")}>
                                {episode.ready ? t("Saved offline", "Offline gespeichert") : failed ? t("Failed · try again", "Fehlgeschlagen · erneut versuchen")
                                    : `${stateLabel(episode, t)}${showsProgress(episode) ? ` · ${downloadPercent(episode)} %` : ""}`}
                                {` · ${audioLabel(episode, t)}`}
                            </Text>
                        </View>
                        {failed && <Text className="text-[13px] text-sm-text-muted">{offlineFailureText(episode.failure, t)}</Text>}
                    </View>
                </Pressable>
            })}
        </View>
        {!showAll && episodes.length > SHORT_LIST && <TextAction label={t("Show all", "Alle anzeigen")} onPress={() => setShowAll(true)} />}
    </View>
}
