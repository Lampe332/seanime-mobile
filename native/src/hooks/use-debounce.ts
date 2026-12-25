import React from "react"

const DEFAULT_DELAY = 500

/** The value once it has not changed for `delay` ms */
export function useDebounce<T>(value: T, delay?: number): T {
    const [settled, setSettled] = React.useState(() => value)

    React.useEffect(() => {
        const timer = setTimeout(() => setSettled(() => value), delay || DEFAULT_DELAY)
        return () => clearTimeout(timer)
    }, [value, delay])

    return settled
}

/** A debounced state that starts over when `initialValue` changes and can be settled at once */
export function useDebounceWithTrigger<T>(initialValue: T, delay = DEFAULT_DELAY) {
    const [start, setStart] = React.useState(() => initialValue)
    const [value, setValue] = React.useState(() => initialValue)
    const [debouncedValue, setDebouncedValue] = React.useState(() => initialValue)
    const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

    // set while rendering, so no frame shows the previous start value
    if (start !== initialValue) {
        setStart(() => initialValue)
        setValue(() => initialValue)
        setDebouncedValue(() => initialValue)
    }

    React.useEffect(() => {
        timer.current = setTimeout(() => setDebouncedValue(() => value), delay)
        return () => clearTimeout(timer.current)
    }, [value, delay])

    const triggerImmediate = React.useCallback((val?: T) => {
        clearTimeout(timer.current)
        setDebouncedValue(() => val === undefined ? value : val)
    }, [value])

    return { value, debouncedValue, setValue, triggerImmediate }
}
