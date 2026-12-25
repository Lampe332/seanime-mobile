import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

// Slips a browser preview forgives and the built app does not (4.6.1, the winter gift): none of them shows in tsc.

const src = path.resolve(__dirname, "..", "..")
const files = (folder: string): string[] => fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(path.join(folder, entry.name)) : [path.join(folder, entry.name)])

describe("source rules", () => {
    it("registers every page of the main group in its tab list, else opening it leads back Home", () => {
        const main = path.join(src, "app", "(main)")
        const layout = fs.readFileSync(path.join(main, "_layout.tsx"), "utf8")
        const pages = files(main).map(file => path.relative(main, file).replace(/\\/g, "/").replace(/\.tsx$/, "")).filter(name => name !== "_layout")
        expect(pages.filter(name => !layout.includes(`<TabTrigger name="${name}"`))).toEqual([])
    })

    it("writes no number without its leading zero as text: react-native-svg does not read \".5\" on Android", () => {
        const found = files(src).filter(file => file.endsWith(".tsx")).flatMap(file =>
            (fs.readFileSync(file, "utf8").match(/\b\w+="-?\.\d+"/g) ?? []).map(text => `${path.relative(src, file)}: ${text}`))
        expect(found).toEqual([])
    })

    it("takes no value from `ref.current++`: the React Compiler hands out the number after it, not the one before", () => {
        const found = files(src).filter(file => /\.tsx?$/.test(file) && !/\.(test|generated)\./.test(file)).flatMap(file =>
            (fs.readFileSync(file, "utf8").match(/(?:=|\(|\[|,|:|\?|return)[ ]*[\w.]+\.current(?:\+\+|--)/g) ?? []).map(text => `${path.relative(src, file)}: ${text}`))
        expect(found).toEqual([])
    })

    it("gives the New head's edge one animated opacity: of two the last one to run wins, and a dark strip covered the banner at rest", () => {
        const head = fs.readFileSync(path.join(src, "components", "shared", "floating-head.tsx"), "utf8")
        const edge = head.slice(head.indexOf("function ScrollEdge("), head.indexOf("function useFloatingGround("))
        expect(edge).toContain("style ?? fadeIn]")
        expect(edge).not.toMatch(/fadeIn, style|style, fadeIn/)
    })
})
