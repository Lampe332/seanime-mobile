import { atom } from "jotai"
import { atomWithStorage } from "@/lib/storage"

export const __extensions_currentPageAtom = atom<"installed" | "marketplace">("installed")

// Default marketplace URL
export const DEFAULT_MARKETPLACE_URL = ""

// Atom to store the marketplace URL in localStorage
export const marketplaceUrlAtom = atomWithStorage<string>(
    "marketplace-url",
    DEFAULT_MARKETPLACE_URL)

// Marketplaces added before (newest first, never the official one): one tap switches back
export const recentMarketplacesAtom = atomWithStorage<string[]>("marketplace-recent", [])

// A marketplace link handed in from outside ("Add to app" on a website): the Marketplace tab opens its add sheet with it
// and clears it. A new object per link, so the same address can come in twice.
export const pendingMarketplaceLinkAtom = atom<{ link: string } | null>(null)
