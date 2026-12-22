import { QueryClient, QueryObserver } from "@tanstack/react-query"
import { afterEach, describe, expect, it } from "vitest"
import { reloadAll, reloadTitleThenLists } from "./list-reload"

const clients: QueryClient[] = []

/** Queries on the screen whose reads after the first are answered by hand */
async function onScreen(names: string[]) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    clients.push(queryClient)
    const asked: string[] = []
    const finish: Record<string, (failed?: boolean) => void> = {}
    let shown = false
    for (const name of names) {
        new QueryObserver(queryClient, {
            queryKey: [name],
            queryFn: () => {
                if (!shown) return Promise.resolve(name)
                asked.push(name)
                return new Promise<string>((resolve, reject) => {
                    finish[name] = failed => failed ? reject(new Error("no network")) : resolve(name)
                })
            },
        }).subscribe(() => undefined)
    }
    await settled()
    shown = true
    return { queryClient, asked, finish }
}

const settled = () => new Promise(resolve => setTimeout(resolve, 5))

afterEach(() => clients.splice(0).forEach(client => client.clear()))

describe("after a change of one title", () => {
    it("reads its page first, then the lists together, and does not wait for the lists", async () => {
        const { queryClient, asked, finish } = await onScreen(["home", "lists", "tags", "page"])
        let done = false
        const reload = reloadTitleThenLists(queryClient, ["page"], [["home"], ["lists"], ["tags"]]).then(() => { done = true })
        await settled()
        expect(asked).toEqual(["page"])
        expect(done).toBe(false)
        finish.page()
        await reload
        await settled()
        expect(asked).toEqual(["page", "home", "lists", "tags"])
    })

    it("a page or a list that cannot be read fails nothing", async () => {
        const { queryClient, asked, finish } = await onScreen(["home", "page"])
        const reload = reloadTitleThenLists(queryClient, ["page"], [["home"]])
        await settled()
        finish.page(true)
        await expect(reload).resolves.toBeUndefined()
        await settled()
        expect(asked).toEqual(["page", "home"])
        finish.home(true)
        await settled()
    })
})

it("a refresh asks for everything at once and is done when all is there", async () => {
    const { queryClient, asked, finish } = await onScreen(["home", "lists"])
    let done = false
    const reload = reloadAll(queryClient, [["home"], ["lists"]]).then(() => { done = true })
    await settled()
    expect(asked).toEqual(["home", "lists"])
    finish.home()
    await settled()
    expect(done).toBe(false)
    finish.lists()
    await reload
})
