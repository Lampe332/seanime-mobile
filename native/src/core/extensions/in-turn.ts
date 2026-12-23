// geschrieben nach: eigenem Verhalten (Stresstest 23.12.2026: zwei Aufrufe für dieselbe Erweiterung zugleich); kein Server-Quelltext

/** The last call per extension: installing, updating and removing one share its files */
const running = new Map<string, Promise<unknown>>()

/** Runs `work` once the calls before it for the same extension are through, whether they failed or not */
export function inTurn<T>(id: string, work: () => Promise<T>): Promise<T> {
    const turn = (running.get(id) ?? Promise.resolve()).then(work, work)
    running.set(id, turn)
    const done = () => {
        if (running.get(id) === turn) running.delete(id)
    }
    turn.then(done, done)
    return turn
}
