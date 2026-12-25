import { expect, test } from "vitest"
import { renderHtml } from "../src/html.ts"
import type { Result } from "../src/types.ts"

test("page text cannot run as code inside the report", () => {
  const attack = `<img src=x onerror="alert(1)">`
  const result: Result = {
    flow: attack,
    browser: "1",
    settle: 300,
    requests: [],
    schedules: 1,
    skipped: [],
    blockedWrites: [],
    milliseconds: 1,
    findings: [{
      verdict: "bug",
      schedule: { late: "a", fromStep: 0, afterStep: 1 },
      request: { key: "a", method: "GET", url: attack, step: 0, causedBy: null },
      repeated: 3,
      attempts: 3,
      difference: { missing: [attack], extra: [attack], stale: [attack] },
      reason: attack,
    }],
  }
  expect(renderHtml(result)).not.toContain("<img src=x")
})
