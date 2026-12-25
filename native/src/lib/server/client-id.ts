import { localStore, sessionStore } from "@/lib/storage"
import { randomUUID } from "expo-crypto"

type ClientIdentity = { clientId: string; clientIdProof: string }

const ID_KEY = "seanime-client-id"
const PROOF_KEY = "seanime-client-id-proof"

const subscribers = new Set<(identity: ClientIdentity) => void>()
let known: ClientIdentity | undefined

/** A broken store must not stop the app: the identity then lasts for this run only */
function attempt<T>(access: () => T): T | undefined {
    try {
        return access()
    }
    catch {
        return undefined
    }
}

function createIdentity(): ClientIdentity {
    const created = { clientId: randomUUID(), clientIdProof: "" }
    attempt(() => localStore.setItem(ID_KEY, created.clientId))
    // a proof belongs to the id it was made for
    attempt(() => sessionStore.removeItem(PROOF_KEY))
    return created
}

/** This installation's id, made on the first call */
export function getClientIdentity(): ClientIdentity {
    if (!known) {
        const clientId = attempt(() => localStore.getItem(ID_KEY))?.trim()
        if (clientId) {
            known = { clientId, clientIdProof: attempt(() => sessionStore.getItem(PROOF_KEY)) ?? "" }
        } else {
            known = createIdentity()
            for (const notify of [...subscribers]) notify({ ...known })
        }
    }
    return { ...known }
}

export function subscribeToClientIdentity(cb: (identity: ClientIdentity) => void): () => void {
    subscribers.add(cb)
    return () => void subscribers.delete(cb)
}
