import Base64 from "crypto-js/enc-base64"
import hmacSHA256 from "crypto-js/hmac-sha256"

const LIFETIME_SECONDS = 24 * 60 * 60
const SECRET_WITHOUT_PASSWORD = "seanime-default-secret"

const urlSafe = (base64: string) => base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "")

/** Signed tokens that open one endpoint for a day, for addresses that cannot carry a header */
export function createServerPasswordHMACAuth(password: string) {
    const secret = password || SECRET_WITHOUT_PASSWORD

    async function generateToken(endpoint: string): Promise<string> {
        const iat = Math.floor(Date.now() / 1000)
        // the signature covers this text, so the order of the keys is part of the format
        const claims = urlSafe(btoa(JSON.stringify({ endpoint, iat, exp: iat + LIFETIME_SECONDS })))
        return `${claims}.${urlSafe(Base64.stringify(hmacSHA256(claims, secret)))}`
    }

    async function generateQueryParam(endpoint: string, symbol = "?"): Promise<string> {
        return `${symbol}token=${encodeURIComponent(await generateToken(endpoint))}`
    }

    return { generateToken, generateQueryParam }
}
