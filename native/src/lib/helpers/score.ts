/** AniList's 0-100 audience score as "8.8", rounded the same way wherever it is shown; null when there is none */
export function formatAverageScore(score100: number | null | undefined, decimalComma = false): string | null {
    if (!score100 || score100 < 0) return null
    const score = (Math.round(score100) / 10).toFixed(1)
    return decimalComma ? score.replace(".", ",") : score
}
