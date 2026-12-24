import type { Flow } from "./types.ts"

export { openBrowser } from "./browser.ts"
export { attempt, check, recordBaseline } from "./check.ts"
export { QueuejumpError } from "./run.ts"
export type * from "./types.ts"

export const defineFlow = (flow: Flow): Flow => flow
