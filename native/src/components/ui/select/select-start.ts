/** A row of the select's list (`min-h-12`); a label over several lines makes its row taller */
export const SELECT_ROW_HEIGHT = 48

/**
 * How far the list is scrolled when it opens: not at all when the chosen row shows anyway, else so that the row stands in
 * the middle, at most to the list's end. `y` and `height` are the row's, `visible` is the list's own height.
 */
export function selectStartOffset({ y, height, content, visible }: { y: number, height: number, content: number, visible: number }): number {
    if (y < 0 || y + height <= visible) return 0
    return Math.max(0, Math.min(Math.round(y - (visible - height) / 2), content - visible))
}
