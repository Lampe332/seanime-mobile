import { expect, it } from "vitest"
import { normalizeAniSkipData } from "./aniskip.utils"

const time = (startTime: number, endTime: number) => ({ interval: { startTime, endTime } })

it("keeps sound times and drops the others", () => {
    const op = time(0, 90), ed = time(1300, 1390)
    expect(normalizeAniSkipData({ op, ed })).toEqual({ op, ed })
    expect(normalizeAniSkipData({ op, ed: time(90, 180) })).toEqual({ op, ed: null })
    expect(normalizeAniSkipData({ op: time(10, 10), ed })).toEqual({ op: null, ed })
    expect(normalizeAniSkipData({ op: time(-1, 10), ed: time(5, NaN) })).toEqual({ op: null, ed: null })
    expect(normalizeAniSkipData(undefined)).toEqual({ op: null, ed: null })
})
