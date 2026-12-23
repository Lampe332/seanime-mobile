/** What of React Native's AppState and react-query's focusManager is needed here */
type AppStates = { currentState?: string | null, addEventListener: (type: "change", listener: (state: string) => void) => { remove: () => void } }
type Focus = { setFocused: (focused?: boolean) => void }

/**
 * react-query's "in front" follows the app's state; `onActive` runs each time the app comes to the front.
 * The state at the start counts too: swiped away while a download holds the process, the old interface left "behind",
 * and the new one may be built after "active" was told; all interval queries (the torrent list) then rested for good.
 * A state that is not known yet counts as in front, the "change" that follows corrects it.
 */
export function followAppState(appState: AppStates, focus: Focus, onActive: () => void) {
    const state = appState.currentState
    focus.setFocused(!state || state === "unknown" ? undefined : state === "active")
    return appState.addEventListener("change", state => {
        focus.setFocused(state === "active")
        if (state === "active") onActive()
    })
}
