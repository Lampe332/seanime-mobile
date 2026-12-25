import { expect, it, vi } from "vitest"

vi.mock("@/lib/feedback", () => ({ successFeedback: () => undefined }))
vi.mock("@/components/ui/toast/toast-store", () => ({ toast: {} }))

import { torrentListQuery } from "./torrent_client.hooks"

it.each([["", "", ""], ["a", "", "?category=a&"], ["", "name", "?sort=name"], ["a", "name", "?category=a&sort=name"]])(
    "torrentListQuery(%j, %j) is %j",
    (category, sort, expected) => {
        expect(torrentListQuery(category, sort)).toBe(expected)
    },
)
