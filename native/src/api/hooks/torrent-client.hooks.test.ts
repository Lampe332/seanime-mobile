import { expect, it, vi } from "vitest"

import { torrentListQuery } from "./torrent-client.hooks"

vi.mock("@/lib/device/feedback", () => ({ successFeedback: () => undefined }))
vi.mock("@/components/ui/toast/toast-store", () => ({ toast: {} }))

it.each([["", "", ""], ["a", "", "?category=a&"], ["", "name", "?sort=name"], ["a", "name", "?category=a&sort=name"]])(
    "torrentListQuery(%j, %j) is %j",
    (category, sort, expected) => {
        expect(torrentListQuery(category, sort)).toBe(expected)
    },
)
