import Svg, { Path } from "react-native-svg"

/**
 * Icons the old app drew from react-icons and that lucide has no match for, with the same paths (react-icons 5), so the
 * spots that showed them look the same: Home's Playlists action, the Continue pill of Continue watching, the airing badge.
 */
type IconProps = { size?: number, color?: string }

/** MdOutlineVideoLibrary: Home › Playlists (home-toolbar.tsx) */
export function VideoLibraryIcon({ size = 24, color = "#ffffff" }: IconProps) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
            <Path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m0 14H8V4h12zM12 5.5v9l6-4.5z" />
        </Svg>
    )
}

/** FaCirclePlay: the filled play disc of the Continue pill (episode-card.tsx `home-resume-action`) */
export function CirclePlayFilledIcon({ size = 24, color = "#ffffff" }: IconProps) {
    return (
        <Svg width={size} height={size} viewBox="0 0 512 512" fill={color}>
            <Path d="M0 256a256 256 0 1 1 512 0A256 256 0 1 1 0 256zM188.3 147.1c-7.6 4.2-12.3 12.3-12.3 20.9l0 176c0 8.7 4.7 16.7 12.3 20.9s16.8 4.1 24.3-.5l144-88c7.1-4.4 11.5-12.1 11.5-20.5s-4.4-16.1-11.5-20.5l-144-88c-7.4-4.5-16.7-4.7-24.3-.5z" />
        </Svg>
    )
}

/** BiPlay: the solid triangle of the empty Playlists sheet (mobile-playlists.tsx `.mp-empty`) */
export function PlaySolidIcon({ size = 24, color = "#ffffff" }: IconProps) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
            <Path d="M7 6v12l10-6z" />
        </Svg>
    )
}

