import React from "react"
import { AccessibilityInfo } from "react-native"

/** Whether a screen reader (TalkBack) is on, kept up to date */
export function useScreenReader() {
    const [on, setOn] = React.useState(false)
    React.useEffect(() => {
        let live = true
        AccessibilityInfo.isScreenReaderEnabled().then(enabled => live && setOn(enabled)).catch(() => {})
        const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setOn)
        return () => {
            live = false
            sub.remove()
        }
    }, [])
    return on
}
