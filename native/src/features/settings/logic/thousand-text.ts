import { getAppLanguage, type Translate } from "@/lib/language/app-language"
import { formatNumber } from "@/lib/i18n/format"
import { DOWNLOADS, STARS } from "@/features/settings/logic/thousand-stars"

// geschrieben nach: eigener Entwurf (Easter Egg "Tausend Lichter")

/*
 * Every text with the two numbers (DOWNLOADS and STARS), written the way the app language writes numbers. The numbers are
 * placeholders in the catalogs, so a new state needs no new translation. The language is read when `t` is there: `t`
 * changes with it, so the React Compiler asks again after a change of the language.
 */
const numbers = () => {
    const language = getAppLanguage()
    return { downloads: formatNumber(DOWNLOADS, language), stars: formatNumber(STARS, language) }
}

/** "3,600 downloads · 37 stars": the line under the number and the row in Settings → About. */
export function milestoneText(t: Translate): string {
    const { downloads, stars } = numbers()
    return t(`${downloads} downloads · ${stars} stars`, `${downloads} Downloads · ${stars} Sterne`)
}

/** The same as an [en, de] pair for the settings search, which translates its entries itself. */
export function milestonePair(): [en: string, de: string] {
    let pair: [string, string] = ["", ""]
    milestoneText((en, de) => {
        pair = [en, de]
        return en
    })
    return pair
}

export function downloadsText(t: Translate): string {
    const { downloads } = numbers()
    return t(`${downloads} downloads`, `${downloads} Downloads`)
}

export function thanksText(t: Translate): string {
    const { downloads, stars } = numbers()
    return t(`${downloads} downloads and ${stars} stars on GitHub. Every dot up there is one download. One of them is yours.`,
        `${downloads} Downloads und ${stars} Sterne auf GitHub. Jeder Punkt da oben ist ein Download. Einer davon ist deiner.`)
}

/** What the screen reader says of the picture. */
export function pictureText(t: Translate): string {
    const { downloads, stars } = numbers()
    return t(`The number ${downloads} made of ${downloads} dots, with ${stars} stars above it`, `Die Zahl ${downloads} aus ${downloads} Punkten, darüber ${stars} Sterne`)
}

/** What it says when the scene opens. */
export function announcement(t: Translate, firstTime: boolean): string {
    const { downloads, stars } = numbers()
    return firstTime
        ? t(`Thank you. Seanime Mobile reached ${downloads} downloads and ${stars} stars on GitHub. You unlocked the Stardust accent color.`,
            `Danke. Seanime Mobile hat ${downloads} Downloads und ${stars} Sterne auf GitHub erreicht. Du hast die Akzentfarbe Sternenstaub freigeschaltet.`)
        : t(`Thank you. Seanime Mobile reached ${downloads} downloads and ${stars} stars on GitHub.`,
            `Danke. Seanime Mobile hat ${downloads} Downloads und ${stars} Sterne auf GitHub erreicht.`)
}
