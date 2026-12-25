import React from "react"

/** A short text over the picture that goes by itself */
export function useFlash() {
    const [message, setMessage] = React.useState<string | null>(null)
    const flashTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    const flash = React.useCallback((text: string, ms: number) => {
        if (flashTimer.current) clearTimeout(flashTimer.current)
        setMessage(text)
        flashTimer.current = setTimeout(() => setMessage(null), ms)
    }, [])
    React.useEffect(() => () => {
        if (flashTimer.current) clearTimeout(flashTimer.current)
    }, [])

    return { message, flash }
}
