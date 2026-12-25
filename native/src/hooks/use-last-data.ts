import React from "react"

/** The last data a query had, so a refetch or a new key keeps the screen instead of showing bones again. */
export function useLastData<T>(data: T | undefined): T | undefined {
    const [last, setLast] = React.useState(data)
    if (data !== undefined && data !== last) setLast(data)
    return data ?? last
}
