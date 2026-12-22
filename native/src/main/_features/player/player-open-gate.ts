/**
 * The core's "watch" for a stream the user already closed while it loaded must not open the player again (PL1-5).
 * Closing bumps a generation; "open-and-await" remembers the generation it started in; "watch" only opens the player
 * when no close happened since. A "watch" without a pending request (a file, a direct start) always opens.
 */
export type PlayerOpenGate = { generation: number, requestedAt: number | null }

export function createPlayerOpenGate(): PlayerOpenGate {
    return { generation: 0, requestedAt: null }
}

/** The core announced a stream ("open-and-await"). */
export function openRequested(gate: PlayerOpenGate) {
    gate.requestedAt = gate.generation
}

/** The core gave the announced stream up ("abort-open"): no "watch" of it comes, and the next one is not its answer. */
export function requestEnded(gate: PlayerOpenGate) {
    gate.requestedAt = null
}

/** The user closed the player. */
export function playerClosed(gate: PlayerOpenGate) {
    gate.generation++
}

/** Whether a "watch" may open the player; it answers the pending request either way. */
export function acceptWatch(gate: PlayerOpenGate): boolean {
    const requestedAt = gate.requestedAt
    gate.requestedAt = null
    return requestedAt === null || requestedAt === gate.generation
}
