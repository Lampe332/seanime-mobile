import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"
import { oncePerPage, PAGE_BACK_BEHAVIOR, pageLeft, pageShown, type PageVisit, titleDepth } from "./page-trail"

/* The app's own tab router (the one expo-router's Tabs run on), so the order Back takes is the real one */
type Route = { key: string, name: string, params?: Record<string, string> }
type State = { index: number, routes: Route[], history?: { key: string, params?: Record<string, string> }[] }
type Router = { getStateForAction: (state: State, action: object, options: object) => { state: State } | string }
const { TabRouter } = createRequire(import.meta.url)("../../../node_modules/expo-router/build/react-navigation/routers/TabRouter.js") as { TabRouter: (options: object) => Router }

const routeNames = ["index", "lists", "entry", "studio", "staff", "manga/entry"]
const options = { routeNames, routeParamList: {}, routeGetIdList: {} }
const start = { stale: false, type: "tab", key: "tabs", index: 0, routeNames, routeKeySeq: 0, routes: [{ key: "index", name: "index" }] }

function walk(steps: [name: string, id?: string][]) {
    const router = TabRouter({ backBehavior: PAGE_BACK_BEHAVIOR })
    let state: State = start
    const step = (action: object) => {
        const result = router.getStateForAction(state, action, options)
        if (typeof result === "string") return false
        state = result.state
        return true
    }
    for (const [name, id] of steps) {
        expect(step({ type: "NAVIGATE", payload: { name, params: id ? { id } : undefined } })).toBe(true)
        // what useTidyHistory does after the page changed
        const history = oncePerPage(state.history ?? [])
        if (history) expect(step({ type: "RESET", payload: { ...state, history } })).toBe(true)
    }
    const back: string[] = []
    while (step({ type: "GO_BACK" })) {
        const route = state.routes[state.index]
        back.push(route.params?.id ? `${route.name} ${route.params.id}` : route.name)
    }
    return back
}

describe("Back between pages", () => {
    it("anime A > studio > anime B: Back shows the studio, then A, then where the user came from", () => {
        expect(walk([["entry", "A"], ["studio", "S"], ["entry", "B"]])).toEqual(["studio S", "entry A", "index"])
    })

    it("a person, another studio and a manga in between keep their own ids too", () => {
        expect(walk([["entry", "A"], ["staff", "P"], ["entry", "B"], ["staff", "Q"], ["manga/entry", "M"], ["staff", "R"], ["entry", "C"]]))
            .toEqual(["staff R", "manga/entry M", "staff Q", "entry B", "staff P", "entry A", "index"])
    })

    it("the pages of the bottom bar come back once, however often they were tapped", () => {
        expect(walk([["lists"], ["index"], ["lists"], ["index"], ["lists"]])).toEqual(["index"])
        expect(walk([["entry", "A"], ["lists"], ["index"], ["lists"], ["entry", "B"], ["lists"]])).toEqual(["entry B", "index", "entry A"])
    })

    it("a tap on the bottom bar in between is a page like any other", () => {
        expect(walk([["entry", "A"], ["lists"], ["entry", "B"]])).toEqual(["lists", "entry A", "index"])
    })

    it("a title opened on the same page is no step here: that is the page's trail", () => {
        expect(walk([["entry", "A"], ["entry", "B"], ["entry", "C"]])).toEqual(["index"])
    })
})

describe("the page's trail", () => {
    it("a title keeps its place when a bar page goes from the history", () => {
        const before = [{ key: "index" }, { key: "entry", params: { id: "A" } }, { key: "lists" }, { key: "entry", params: { id: "B" } }, { key: "lists" }]
        expect(titleDepth(oncePerPage(before)!)).toBe(titleDepth(before))
    })

    it("A > related B > Home by the bar > Back: B still knows A", () => {
        const left = pageLeft([], visit(1, "B", "A"), 1)
        expect(pageShown(left, 1, "B").trail).toEqual(["A"])
    })

    const visit = (depth: number, id: string, ...trail: string[]): PageVisit => ({ depth, id, trail })

    it("A > related B > studio > Back: B still knows A", () => {
        const left = pageLeft([], visit(2, "B", "A"), 3)
        expect(pageShown(left, 2, "B")).toEqual({ visits: [], trail: ["A"] })
    })

    it("two visits of the page each keep their own titles", () => {
        // A > B > studio > C > D > studio
        const first = pageLeft([], visit(2, "B", "A"), 3)
        const opened = pageShown(first, 4, "C")
        expect(opened.trail).toEqual([])
        const second = pageLeft(opened.visits, visit(4, "D", "C"), 5)
        const back = pageShown(second, 4, "D")
        expect(back.trail).toEqual(["C"])
        expect(pageShown(pageLeft(back.visits, visit(4, "C"), 3), 2, "B").trail).toEqual(["A"])
    })

    it("a page left with Back starts anew the next time", () => {
        expect(pageLeft([], visit(2, "B", "A"), 1)).toEqual([])
        expect(pageShown([visit(2, "B", "A")], 2, "X")).toEqual({ visits: [], trail: [] })
    })
})
