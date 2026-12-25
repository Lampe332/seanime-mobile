

/**
 * AniList's average/mean score (0-100) as the 0-10 the cover tabs show, one decimal: 87 → "8.7" (German "8,7").
 * Nothing (null) for no score. Every place that shows the audience score uses this, so all round the same.
 */
export function formatAverageScore(score100: number | null | undefined, decimalComma = false): string | null {
    if (!score100 || score100 <= 0) return null
    const text = (Math.round(score100) / 10).toFixed(1)
    return decimalComma ? text.replace(".", ",") : text
}
