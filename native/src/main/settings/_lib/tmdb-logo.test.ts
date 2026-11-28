import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { TMDB_LOGO_FILE, TMDB_LOGO_SVG } from "./tmdb-logo"

describe("TMDB logo", () => {
    it("is the text of assets/tmdb/tmdb-logo.svg, or null without that file", () => {
        const file = join(__dirname, "..", "..", "..", "..", TMDB_LOGO_FILE)
        if (!existsSync(file)) return expect(TMDB_LOGO_SVG).toBeNull()
        expect(TMDB_LOGO_SVG).toBe(readFileSync(file, "utf8").trim())
    })
})
