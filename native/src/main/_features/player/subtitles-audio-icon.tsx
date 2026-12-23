import React from "react"
import Svg, { Path } from "react-native-svg"

/** "Subtitles & audio" of the player's top bar: lines of text in a picture whose open side sounds. Drawn like lucide's icons (24 grid, stroke 2, round) */
export function SubtitlesAudioIcon({ size = 24, color = "#ffffff" }: { size?: number, color?: string }) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M14 5H5a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h9" />
            <Path d="M6 11h6" />
            <Path d="M6 15h3.5" />
            <Path d="M16.5 9.2a4 4 0 0 1 0 5.6" />
            <Path d="M19.4 6.3a8 8 0 0 1 0 11.4" />
        </Svg>
    )
}
