import { expect, it } from "vitest"
import { getCustomSourceMediaSiteUrl, isCustomSource } from "./utils"

it("knows custom source ids", () => {
    expect([2147483647, 2147483648, null, undefined].map(isCustomSource)).toEqual([false, true, false, false])
})

it("reads the site address out of a custom source's", () => {
    expect(getCustomSourceMediaSiteUrl({ siteUrl: "ext_custom_source_abc|END|https://x.y/1" })).toBe("https://x.y/1")
    expect(getCustomSourceMediaSiteUrl({ siteUrl: "https://x.y/1" })).toBe("https://x.y/1")
    expect(getCustomSourceMediaSiteUrl({})).toBeNull()
    expect(getCustomSourceMediaSiteUrl(null)).toBeNull()
})
