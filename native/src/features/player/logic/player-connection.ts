import type { Translate } from "@/lib/app-language"
import { onlineManager } from "@tanstack/react-query"
import React from "react"

const subscribe = (listener: () => void) => onlineManager.subscribe(listener)
const isOnline = () => onlineManager.isOnline()

/** Whether the device has a connection (client-providers.tsx feeds the manager from NetInfo) */
export const useIsOnline = () => React.useSyncExternalStore(subscribe, isOnline, isOnline)

/** Without a connection no other server or source helps: the reason instead of that advice */
export const noConnectionText = (t: Translate) =>
    t("No internet connection, so the episodes could not be loaded.", "Keine Internetverbindung, deshalb konnten die Folgen nicht geladen werden.")
