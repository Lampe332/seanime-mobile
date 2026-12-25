import type { ExpoMpvViewRef } from "expo-mpv"
import React from "react"

export type MpvRef = React.RefObject<ExpoMpvViewRef | null>

/** mpv's time as it was last heard */
export type TimeRef = React.RefObject<{ currentTime: number, duration: number, paused: boolean }>
