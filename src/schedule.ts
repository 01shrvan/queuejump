import type { RequestInfo, Schedule } from "./types.ts"

export function planSchedules(requests: RequestInfo[], steps: number): Schedule[] {
  const plans: Schedule[] = []
  for (const request of requests) {
    for (let after = request.step + 1; after < steps; after++) {
      plans.push({ late: request.key, fromStep: request.step, afterStep: after })
    }
  }
  return plans.sort((a, b) => a.afterStep - a.fromStep - (b.afterStep - b.fromStep))
}
