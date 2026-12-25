import { ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

// export type ComponentAnatomy<T extends Anatomy> = {
//     [K in keyof T as `${string & K}Class`]?: string
// }

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}
