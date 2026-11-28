// Vitest runs in Node without Expo's native modules: an optional native module is absent, as in a build without it.
export function requireOptionalNativeModule<T>(_name: string): T | null {
    return null
}
