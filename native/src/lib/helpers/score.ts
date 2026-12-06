import { cn } from "@/components/ui/core/styling"

export function getScoreColor(score: number, kind: "audience" | "user"): string {
    if (score < 40) { // 0-39
        return cn(
            // kind === "audience" && "bg-red-800 bg-opacity-70",
            kind === "audience" && "text-audienceScore-300 bg-black bg-opacity-20",
            kind === "user" && "bg-red-600 bg-opacity-90",
            // "text-red-200",
        )
    }
    if (score < 60) { // 30-59
        return cn(
            // kind === "audience" && "bg-amber-800 bg-opacity-70",
            kind === "audience" && "text-audienceScore-500 bg-black bg-opacity-20",
            kind === "user" && "bg-amber-800 bg-opacity-90",
            // "text-amber-200",
        )
    }
    if (score < 70) { // 60-69
        return cn(
            // kind === "audience" && "bg-lime-800 bg-opacity-70",
            kind === "audience" && "text-audienceScore-600 bg-black bg-opacity-20",
            kind === "user" && "bg-lime-600 bg-opacity-90",
            // "text-lime-200",
        )
    }
    // if (score < 80) { // 70-79
    //     return cn(
    //         // kind === "audience" && "bg-emerald-800 bg-opacity-70",
    //         // "text-emerald-100",
    //         kind === "audience" && "text-emerald-300 bg-black bg-opacity-20",
    //         kind === "user" && "bg-emerald-600 bg-opacity-90 text-white",
    //     )
    // }
    if (score < 82) {
        return cn(
            // kind === "audience" && "bg-emerald-800 bg-opacity-70",
            // "text-emerald-100",
            kind === "audience" && "text-audienceScore-700 bg-black bg-opacity-20",
            kind === "user" && "bg-green-600 bg-opacity-90 text-white",
        )
    }
    // 90-100
    return cn(
        // kind === "audience" && "bg-indigo-600 bg-opacity-60 text-gray-100",
        kind === "audience" && "text-indigo-300 bg-black bg-opacity-20",
        kind === "user" && "bg-indigo-600 bg-opacity-80 text-white",
    )
}

/**
 * AniList's average/mean score (0-100) as the 0-10 the cover tabs show, one decimal: 87 → "8.7" (German "8,7").
 * Nothing (null) for no score. Every place that shows the audience score uses this, so all round the same.
 */
export function formatAverageScore(score100: number | null | undefined, decimalComma = false): string | null {
    if (!score100 || score100 <= 0) return null
    const text = (Math.round(score100) / 10).toFixed(1)
    return decimalComma ? text.replace(".", ",") : text
}
