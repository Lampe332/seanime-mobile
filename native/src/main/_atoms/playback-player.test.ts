import { expect, it } from "vitest"
import { usesAndroidBuiltInPlayer } from "./playback.atoms"

it("plays downloads in the app unless the external link is chosen", () => {
    expect(["default", "", "nativeplayer"].map(usesAndroidBuiltInPlayer)).toEqual([true, true, true])
    expect(usesAndroidBuiltInPlayer("externalPlayerLink")).toBe(false)
})
