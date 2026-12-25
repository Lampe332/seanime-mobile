import { describe, expect, it } from "vitest"
import {
    accountTourAction, anilistPromptAction, linkSheetStep, linkStepSwitch, marketplaceStepDone, pickSheetExit, setupCardShown, tourEndIsSeen, tutorialAutoStarts, tutorialEnd, tutorialStepIds, cardButtons, cardEnterFrom, cardWidth, computePopoverPosition, dimStrips, followBackIndex, irisRect, isOffScreen, mixRect, nextIndex, padRect,
    cardCoversAnchor, cardSpot, prevIndex, resolvePlacement, spotlightPath,
} from "./tour-logic"

describe("the spotlight's moves (E5)", () => {
    const a = { top: 100, left: 20, width: 60, height: 40 }
    const b = { top: 500, left: 220, width: 160, height: 80 }
    it("glides the cutout from target to target", () => {
        expect(mixRect(a, b, 0)).toEqual(a)
        expect(mixRect(a, b, 1)).toEqual(b)
        expect(mixRect(a, b, 0.5)).toEqual({ top: 300, left: 120, width: 110, height: 60 })
    })
    it("opens the iris from the target's centre", () => {
        expect(irisRect(a)).toEqual({ top: 120, left: 50, width: 0, height: 0 })
        // a cutout of no size draws no hole
        expect(spotlightPath(phone, irisRect(a))).toBe(spotlightPath(phone, null))
    })
    it("lets a card come out of its target's side, its origin on the edge facing the target", () => {
        expect(cardEnterFrom("bottom", 18)).toEqual({ dx: 0, dy: -18, origin: "50% 0%" })
        expect(cardEnterFrom("top", 18)).toEqual({ dx: 0, dy: 18, origin: "50% 100%" })
        expect(cardEnterFrom("left", 22)).toEqual({ dx: 22, dy: 0, origin: "100% 50%" })
        expect(cardEnterFrom("right", 22)).toEqual({ dx: -22, dy: 0, origin: "0% 50%" })
    })
})

const phone = { width: 384, height: 823 }

// the mobile tutorial's order (mobile-tutorial.tsx), targets as registered
const steps = [
    { id: "welcome" },
    { id: "add-marketplace", target: "marketplace-change-repo" },
    { id: "get-link", target: "marketplace-link-help" },
    { id: "add-link", target: "marketplace-repo-save", disableBack: true },
    { id: "pick-source", target: "source-picker-sheet", disableBack: true },
    { id: "account", disableBack: true },
    { id: "watch", disableBack: true },
    { id: "done", disableBack: true },
]

describe("tour step order", () => {
    it("goes forward and ends after the last step", () => {
        expect(nextIndex(steps, 0)).toBe(1)
        expect(nextIndex(steps, steps.length - 1)).toBeNull()
    })

    it("Back goes one step back, not from the first or a one-way step", () => {
        expect(prevIndex(steps, 2)).toBe(1)
        expect(prevIndex(steps, 0)).toBeNull()
        expect(prevIndex(steps, 7)).toBeNull()
    })

    it("follows Android Back to the latest earlier step whose target is shown (F2)", () => {
        // Back closed the repository sheet: the marketplace's repository button is still there
        expect(followBackIndex(steps, 2, target => target === "marketplace-change-repo")).toBe(1)
        expect(followBackIndex(steps, 3, target => target === "marketplace-change-repo")).toBe(1)
        // nothing earlier on screen: the tour ends
        expect(followBackIndex(steps, 2, () => false)).toBe(-1)
        // the welcome card has no target and is never a place to return to
        expect(followBackIndex(steps, 1, () => true)).toBe(-1)
    })

    it("shows the account card after the sources, one way like the cards after it", () => {
        const account = steps.findIndex(step => step.id === "account")
        expect(nextIndex(steps, account)).toBe(steps.findIndex(step => step.id === "watch"))
        expect(prevIndex(steps, account)).toBeNull()
    })
})

describe("the account card after an update (4.2.0)", () => {
    const base = { tutorialSeen: true, accountTourSeen: false, accountLoaded: true, signedIn: false }
    it("shows the card once to who knew the setup tour before it had the card", () => {
        expect(accountTourAction(base)).toBe("show")
        expect(accountTourAction({ ...base, accountTourSeen: true })).toBeNull()
    })
    it("leaves a fresh install to the setup tour, which has the card", () => {
        expect(accountTourAction({ ...base, tutorialSeen: false })).toBeNull()
    })
    it("waits for the account to load and marks a signed-in device seen without a card", () => {
        expect(accountTourAction({ ...base, accountLoaded: false })).toBeNull()
        expect(accountTourAction({ ...base, signedIn: true })).toBe("mark-seen")
    })
    it("the card on its own has only Done", () => {
        expect(cardButtons({ disableBack: true }, 0, 1, true)).toEqual({ skip: false, back: false, next: true })
    })
})

describe("tour card buttons", () => {
    it("a tap-to-continue step shows only Skip next to its target", () => {
        expect(cardButtons({ hideNextButton: true }, 3, 9, false)).toEqual({ skip: true, back: false, next: false })
    })

    it("the same step as a centred fallback gets Next and Back (F5)", () => {
        expect(cardButtons({ hideNextButton: true }, 3, 9, true)).toEqual({ skip: true, back: true, next: true })
    })

    it("the account card keeps Skip but has no Back", () => {
        expect(cardButtons({ disableBack: true }, 7, 9, true)).toEqual({ skip: true, back: false, next: true })
    })

    it("the finale has no Skip and no Back", () => {
        expect(cardButtons({ disableBack: true }, 8, 9, true)).toEqual({ skip: false, back: false, next: true })
    })
})

describe("tour card placement", () => {
    it("keeps 32dp of the window free beside a card", () => {
        expect(cardWidth(true, phone)).toBe(352)
        expect(cardWidth(false, { width: 1280, height: 800 })).toBe(340)
        expect(cardWidth(true, { width: 1280, height: 800 })).toBe(440)
    })

    it("places the card by its own height above the Menu button with a 12dp gap (F1)", () => {
        const menu = padRect({ top: 755, left: 300, width: 76, height: 56 }, 8)
        const placement = resolvePlacement(menu, 340, 154, "top", phone)
        expect(placement).toBe("top")
        const position = computePopoverPosition(menu, 340, 154, placement, phone)
        expect(position.top + 154 + 12).toBe(menu.top)
        // clamped 16dp inside the right edge
        expect(position.left).toBe(phone.width - 16 - 340)
    })

    it("takes the side with the most room when the preferred one has none", () => {
        // a menu row on the right half of a phone: "left" is too narrow for 340dp, the bottom has the most room
        const row = { top: 200, left: 120, width: 250, height: 56 }
        expect(resolvePlacement(row, 340, 120, "left", phone)).toBe("bottom")
        // the tablet's rail: the card goes right beside it (T2)
        const tabletMenu = { top: 600, left: 8, width: 80, height: 64 }
        expect(resolvePlacement(tabletMenu, 340, 155, "right", { width: 1280, height: 800 })).toBe("right")
    })

    it("keeps a card above a sheet 12dp clear of it", () => {
        const sheet = padRect({ top: 450, left: 8, width: 368, height: 300 }, 4)
        const position = computePopoverPosition(sheet, 352, 180, resolvePlacement(sheet, 352, 180, "top", phone), phone)
        expect(sheet.top - (position.top + 180)).toBe(12)
    })

    it("knows when even the compact card would lie on its open sheet (F2)", () => {
        const sheet = (top: number) => ({ top, left: 0, width: 390, height: 300 })
        expect(cardCoversAnchor(82, 56, sheet(150), "top")).toBe(false)
        expect(cardCoversAnchor(40, 56, sheet(60), "top")).toBe(true)
        // edge to edge is not covering
        expect(cardCoversAnchor(40, 56, sheet(96), "top")).toBe(false)
        expect(cardCoversAnchor(40, 56, sheet(60), "left")).toBe(false)
    })
})

describe("spotlight", () => {
    it("cuts the target out of the dim layer", () => {
        expect(spotlightPath(phone, null)).toBe("M0,0 H384 V823 H0 Z")
        expect(spotlightPath(phone, { top: 10, left: 10, width: 40, height: 40 })).toContain("M18,10")
    })

    it("lets taps only through the cutout: four strips cover the rest", () => {
        const hole = { top: 100, left: 50, width: 100, height: 60 }
        const strips = dimStrips(hole, phone)
        const area = strips.reduce((sum, r) => sum + r.width * r.height, 0)
        expect(area).toBe(phone.width * phone.height - hole.width * hole.height)
        // none of them covers the cutout's middle
        const inside = (r: { top: number, left: number, width: number, height: number }) => 100 < r.left + r.width && 100 > r.left && 130 > r.top && 130 < r.top + r.height
        expect(strips.some(inside)).toBe(false)
    })

    it("opens a whole sheet: the strips cover exactly the area above it (F2)", () => {
        const viewport = { width: 390, height: 844 }
        const sheet = { top: 480, left: 0, width: 390, height: 364 }
        const strips = dimStrips(sheet, viewport)
        expect(strips).toEqual([{ top: 0, left: 0, width: 390, height: 480 }])
        expect(strips.some(r => r.top + r.height > sheet.top)).toBe(false)
    })

    it("knows when a target has to be scrolled into view first", () => {
        expect(isOffScreen({ top: 900, left: 0, width: 48, height: 48 }, phone, 24, 80)).toBe(true)
        expect(isOffScreen({ top: 300, left: 0, width: 48, height: 48 }, phone, 24, 80)).toBe(false)
    })
})

describe("first-run tutorial", () => {
    it("leads from the marketplace button over the link to the source sheet", () => {
        expect(tutorialStepIds({})).toEqual(["welcome", "add-marketplace", "get-link", "add-link", "pick-source", "account", "watch", "done"])
        expect(tutorialStepIds({})).toEqual(steps.map(step => step.id))
        // from the Extensions page's menu and from Settings it is the whole tour, also once the account card was seen
        expect(tutorialStepIds({ fromExtensions: true, accountSeen: true })).toEqual(tutorialStepIds({}))
    })

    it("goes on without the welcome card, and without an account card that was shown (E3)", () => {
        expect(tutorialStepIds({ resume: true })).toEqual(tutorialStepIds({}).slice(1))
        expect(tutorialStepIds({ resume: true, accountSeen: true })).toEqual(["add-marketplace", "get-link", "add-link", "pick-source", "watch", "done"])
    })

    it("leads from an anime without a source only to the source sheet (E4)", () => {
        expect(tutorialStepIds({ animeId: 21 })).toEqual(["add-marketplace", "get-link", "add-link", "pick-source"])
    })

    it("ends on Home, on the anime it came from, or stays on the Extensions page", () => {
        const total = steps.length
        expect(tutorialEnd({}, "finished", total - 1, total)).toEqual({ seen: true, accountSeen: true, goTo: "home" })
        expect(tutorialEnd({ resume: true }, "finished", 5, 6).goTo).toBe("home")
        expect(tutorialEnd({ fromExtensions: true }, "finished", total - 1, total).goTo).toBeNull()
        // the short run never showed the account card
        expect(tutorialEnd({ animeId: 21 }, "finished", 3, 4)).toEqual({ seen: true, accountSeen: false, goTo: "anime" })
    })

    it("stays where the user is after Skip or Back, and open unless it was left in the middle by Skip", () => {
        expect(tutorialEnd({}, "skipped", 3, steps.length)).toEqual({ seen: true, accountSeen: true, goTo: null })
        expect(tutorialEnd({}, "skipped", 0, steps.length)).toEqual({ seen: false, accountSeen: false, goTo: null })
        expect(tutorialEnd({}, "dismissed", 3, steps.length)).toEqual({ seen: false, accountSeen: false, goTo: null })
        // the source sheet is the short run's last card: closing it without a source is no end
        expect(tutorialEnd({ animeId: 21 }, "dismissed", 3, 4)).toEqual({ seen: false, accountSeen: false, goTo: "anime" })
    })

    it("shows two buttons on the welcome card (Later and Show me), no Back", () => {
        expect(cardButtons({}, 0, steps.length, false)).toMatchObject({ skip: true, back: false, next: true })
    })

    it("does not count Later or Back on the welcome card as seen", () => {
        expect(tourEndIsSeen("skipped", 0, steps.length)).toBe(false)
        expect(tourEndIsSeen("dismissed", 0, steps.length)).toBe(false)
    })

    it("counts Skip in the middle and the end as seen, leaving with Back only on the last card", () => {
        expect(tourEndIsSeen("skipped", 4, steps.length)).toBe(true)
        expect(tourEndIsSeen("finished", steps.length - 1, steps.length)).toBe(true)
        expect(tourEndIsSeen("dismissed", 4, steps.length)).toBe(false)
        expect(tourEndIsSeen("dismissed", steps.length - 1, steps.length)).toBe(true)
    })

    it("moves from the empty field (5a) to the found link (5b) and back", () => {
        expect(linkStepSwitch("get-link", true)).toBe("add-link")
        expect(linkStepSwitch("get-link", false)).toBeNull()
        expect(linkStepSwitch("add-link", false)).toBe("get-link")
        expect(linkStepSwitch("add-link", true)).toBeNull()
        // the sheet opened outside those two cards or outside the tour
        expect(linkStepSwitch("pick-source", true)).toBeNull()
        expect(linkStepSwitch(undefined, true)).toBeNull()
    })
})

describe("the source sheet on the tour", () => {
    it("goes on with Done, and however the sheet is left once a source is installed", () => {
        expect(pickSheetExit("done", true)).toBe("next")
        expect(pickSheetExit("closed", true)).toBe("next")
        expect(pickSheetExit("skip", true)).toBe("next")
    })

    it("puts the tour off when the sheet is left without a source", () => {
        expect(pickSheetExit("skip", false)).toBe("put-off")
        expect(pickSheetExit("closed", false)).toBe("put-off")
        // ending there does not count as seen: Home keeps its card
        expect(tourEndIsSeen("dismissed", steps.findIndex(step => step.id === "pick-source"), steps.length)).toBe(false)
    })

    it("leads back to the link card for another marketplace", () => {
        expect(pickSheetExit("other-marketplace", false)).toBe("get-link")
        expect(pickSheetExit("other-marketplace", true)).toBe("get-link")
    })
})

describe("after Later", () => {
    const fresh = { seen: false, putOff: false, loaded: true, hasStreamingSource: false, screenFree: true }
    it("starts the tour by itself on a fresh install with a free screen", () => {
        expect(tutorialAutoStarts(fresh)).toBe(true)
        expect(tutorialAutoStarts({ ...fresh, loaded: false })).toBe(false)
        expect(tutorialAutoStarts({ ...fresh, screenFree: false })).toBe(false)
        expect(tutorialAutoStarts({ ...fresh, seen: true })).toBe(false)
        expect(tutorialAutoStarts({ ...fresh, hasStreamingSource: true })).toBe(false)
    })

    it("does not bring the welcome card back on the next app start", () => {
        expect(tutorialAutoStarts({ ...fresh, putOff: true })).toBe(false)
    })

    const card = { putOff: true, seen: false, tourActive: false, loaded: true, sources: 0, otherWay: false }
    it("keeps Home's card until a streaming or manga source is installed", () => {
        expect(setupCardShown(card)).toBe(true)
        expect(setupCardShown({ ...card, sources: 1 })).toBe(false)
    })

    it("offers the setup after a skipped or finished tour without a source, not to who watches another way", () => {
        const seen = { ...card, putOff: false, seen: true }
        expect(setupCardShown(seen)).toBe(true)
        expect(setupCardShown({ ...seen, sources: 1 })).toBe(false)
        expect(setupCardShown({ ...seen, otherWay: true })).toBe(false)
        // who put the tour off is still offered it
        expect(setupCardShown({ ...card, otherWay: true })).toBe(true)
    })

    it("shows no card before Later, during the tour or while the lists load", () => {
        expect(setupCardShown({ ...card, putOff: false })).toBe(false)
        expect(setupCardShown({ ...card, tourActive: true })).toBe(false)
        expect(setupCardShown({ ...card, loaded: false })).toBe(false)
    })
})

describe("linkSheetStep", () => {
    it("follows the sheet's two cards when it was opened in the app", () => {
        expect(linkSheetStep("get-link", true, false)).toBe("add-link")
        expect(linkSheetStep("add-link", false, false)).toBe("get-link")
        expect(linkSheetStep("pick-source", true, false)).toBeNull()
        expect(linkSheetStep(undefined, true, false)).toBeNull()
    })

    it("moves onto the sheet's card when a link from outside opened it", () => {
        expect(linkSheetStep("add-marketplace", true, true)).toBe("add-link")
        expect(linkSheetStep("pick-source", false, true)).toBe("get-link")
        expect(linkSheetStep("account", true, true)).toBe("add-link")
        // on the sheet's own cards it follows the field, outside the tour nothing happens
        expect(linkSheetStep("add-link", true, true)).toBeNull()
        expect(linkSheetStep("get-link", false, true)).toBeNull()
        expect(linkSheetStep("get-link", true, true)).toBe("add-link")
        expect(linkSheetStep(undefined, true, true)).toBeNull()
    })
})

describe("anilistPromptAction", () => {
    const base = { pending: true, loaded: true, signedIn: false, tourActive: false, tutorialWillStart: false, onHome: true }
    it("does nothing when not pending", () => expect(anilistPromptAction({ ...base, pending: false })).toBeNull())
    it("waits until everything is loaded", () => expect(anilistPromptAction({ ...base, loaded: false })).toBeNull())
    it("drops the prompt when already signed in, even during a tour", () => expect(anilistPromptAction({ ...base, signedIn: true, tourActive: true })).toBe("drop"))
    it("waits while a tour runs", () => expect(anilistPromptAction({ ...base, tourActive: true })).toBeNull())
    it("waits while the tutorial is about to start", () => expect(anilistPromptAction({ ...base, tutorialWillStart: true })).toBeNull())
    it("opens once no tour runs or starts", () => expect(anilistPromptAction(base)).toBe("open"))
    it("waits for Home, but drops anywhere", () => {
        expect(anilistPromptAction({ ...base, onHome: false })).toBeNull()
        expect(anilistPromptAction({ ...base, onHome: false, signedIn: true })).toBe("drop")
    })
})

describe("cardSpot", () => {
    const phone = { width: 390, height: 844 }
    const insetTop = 32
    it("puts the card above a sheet that leaves room", () => {
        const sheet = { top: 480, left: 0, width: 390, height: 364 }
        expect(cardSpot(sheet, 340, 180, 56, "top", phone, insetTop)).toEqual({ placement: "top", top: 288, left: 25, compact: false })
    })
    it("goes compact at the top when the sheet fills the height", () => {
        const spot = cardSpot({ top: 40, left: 0, width: 390, height: 800 }, 340, 180, 56, "top", phone, insetTop)
        expect(spot.compact).toBe(true)
        expect(spot.top).toBe(40)
        expect(spot.left).toBe(25)
    })
    it("goes compact just above a sheet the keyboard pushed up", () => {
        const spot = cardSpot({ top: 150, left: 0, width: 390, height: 694 }, 340, 180, 56, "top", phone, insetTop)
        expect(spot).toEqual({ placement: "top", top: 82, left: 25, compact: true })
    })
    it("keeps the card beside the tablet's side sheet", () => {
        const spot = cardSpot({ top: 0, left: 800, width: 480, height: 800 }, 340, 180, 56, "left", { width: 1280, height: 800 }, 24)
        expect(spot).toEqual({ placement: "left", top: 310, left: 448, compact: false })
    })
    it("takes another side like resolvePlacement when the preferred one has no room", () => {
        const anchor = { top: 60, left: 145, width: 100, height: 40 }
        const spot = cardSpot(anchor, 340, 180, 56, "top", phone, insetTop)
        expect(spot.placement).toBe(resolvePlacement(anchor, 340, 180, "top", phone))
        expect(spot).toEqual({ placement: "bottom", top: 112, left: 25, compact: false })
    })
})

describe("linkSheetStep with the marketplace already added (F1b)", () => {
    it("goes on to the sources from the sheet's cards or a link from outside", () => {
        expect(linkSheetStep("get-link", false, false, true)).toBe("pick-source")
        expect(linkSheetStep("add-link", true, false, true)).toBe("pick-source")
        expect(linkSheetStep("menu", false, true, true)).toBe("pick-source")
    })
    it("leaves other steps and a tour that is not running alone", () => {
        expect(linkSheetStep("menu", false, false, true)).toBeNull()
        expect(linkSheetStep(undefined, false, true, true)).toBeNull()
    })
})

describe("marketplaceStepDone", () => {
    it("is done on the marketplace step with a marketplace of the user's own that has sources", () => {
        expect(marketplaceStepDone("add-marketplace", true, true)).toBe(true)
        expect(marketplaceStepDone("add-marketplace", false, true)).toBe(false)
        expect(marketplaceStepDone("add-marketplace", true, false)).toBe(false)
        expect(marketplaceStepDone("get-link", true, true)).toBe(false)
        expect(marketplaceStepDone(undefined, true, true)).toBe(false)
    })
})
