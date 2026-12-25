import { atom, getDefaultStore, useAtomValue } from "jotai"
import type React from "react"
import { nextIndex, prevIndex, type TourEnd, type TourStepPlacement } from "./tour-logic"
import { waitForTourTarget } from "./tour-targets"

/** With `target` a registered element is highlighted, without it the card is centred */
export type TourStep = {
    id: string
    content: React.ReactNode
    title?: React.ReactNode
    hero?: "intro" | "celebrate"

    /** runs before the step is shown: opens a page or a sheet */
    prepare?: () => Promise<void> | void
    condition?: () => boolean
    conditionFailBehavior?: "skip" | "modal"

    target?: string
    /** default 3000 */
    waitForTargetMs?: number
    targetNotFoundBehavior?: "skip" | "modal"
    /** default 8 */
    spotlightPadding?: number
    allowTargetInteraction?: boolean
    advanceOnTargetClick?: boolean
    advanceOnSelectorClick?: string
    openTarget?: string

    placement?: TourStepPlacement
    cardTarget?: string
    cardHidden?: boolean
    popoverWidth?: number | string

    nextLabel?: string
    prevLabel?: string
    skipLabel?: string
    disableBack?: boolean
    hideControls?: boolean
    hideNextButton?: boolean
    ignoreOutsideClick?: boolean
}

type TourState = {
    active: boolean
    tourId: string | null
    steps: TourStep[]
    currentIndex: number
    status: "idle" | "preparing" | "seeking"
    /** the current step is a centred card although it may name a target */
    asModal: boolean
    onEnd?: (reason: TourEnd, at: number, total: number) => void
}

const NO_TOUR: TourState = { active: false, tourId: null, steps: [], currentIndex: 0, status: "idle", asModal: false }

export const tourAtom = atom<TourState>(NO_TOUR)

// also used outside of React
const store = getDefaultStore()
const state = () => store.get(tourAtom)
const change = (patch: Partial<TourState>) => store.set(tourAtom, current => ({ ...current, ...patch }))

/** Counts up with every start, step change and end: a step still preparing sees that it is no longer wanted */
let run = 0

/** Gets a step ready. "skip" when it cannot be shown and wants to be left out then */
async function readyStep(step: TourStep, isCancelled: () => boolean): Promise<"target" | "modal" | "skip"> {
    const conditionMet = step.condition?.() ?? true
    if (!conditionMet && step.conditionFailBehavior === "skip") return "skip"
    if (step.prepare) {
        change({ status: "preparing" })
        await step.prepare()
    }
    if (isCancelled() || !conditionMet) return "modal"
    if (!step.target) return "target"
    change({ status: "seeking" })
    const found = await waitForTourTarget(step.target, step.waitForTargetMs ?? 3000, isCancelled)
    return found ? "target" : step.targetNotFoundBehavior ?? "modal"
}

async function show(index: number) {
    const { steps } = state()
    const step = steps[index]
    if (!step) return
    const own = ++run
    const isCancelled = () => own !== run

    let outcome: Awaited<ReturnType<typeof readyStep>>
    try {
        outcome = await readyStep(step, isCancelled)
    } catch (error) {
        if (isCancelled()) return
        console.error("[Tour] Step transition failed:", error)
        outcome = "skip"
    }
    if (isCancelled()) return
    if (outcome === "skip") return advance(index)
    // only now: until here the old step stays on screen
    change({ currentIndex: index, status: "idle", asModal: outcome === "modal" })
}

function advance(from: number) {
    const next = nextIndex(state().steps, from)
    if (next === null) tour.stop("finished")
    else void show(next)
}

export const tour = {
    state,
    start(steps: TourStep[], tourId: string, onEnd?: TourState["onEnd"]) {
        if (!steps.length) return
        store.set(tourAtom, { ...NO_TOUR, active: true, tourId, steps, onEnd })
        void show(0)
    },
    next() {
        const { active, currentIndex } = state()
        if (active) advance(currentIndex)
    },
    prev() {
        const { active, steps, currentIndex } = state()
        const previous = active ? prevIndex(steps, currentIndex) : null
        if (previous !== null) void show(previous)
    },
    goTo(stepId: string) {
        void show(state().steps.findIndex(step => step.id === stepId))
    },
    stop(reason: TourEnd = "dismissed") {
        const { active, onEnd, currentIndex, steps } = state()
        run++
        store.set(tourAtom, NO_TOUR)
        if (active) onEnd?.(reason, currentIndex, steps.length)
    },
}

export function useTourState() {
    return useAtomValue(tourAtom)
}
