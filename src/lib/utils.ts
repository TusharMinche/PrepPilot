import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Compose className strings: clsx for conditional logic + tailwind-merge to
 * dedupe conflicting utility classes (e.g. `p-2` vs `p-4`).
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
