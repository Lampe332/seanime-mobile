// Vitest runs in Node without Expo's native modules; Node's crypto has the same randomUUID and digest.
import { webcrypto } from "node:crypto"

export { randomUUID } from "node:crypto"

export enum CryptoDigestAlgorithm {
    SHA256 = "SHA-256",
}

export const digest = (algorithm: CryptoDigestAlgorithm, data: Uint8Array<ArrayBuffer>) => webcrypto.subtle.digest(algorithm, data)
