import { test as base } from "@playwright/test"
import { check, QueuejumpError, type Flow, type Result } from "./index.ts"
import { describe } from "./report.ts"

export type PluginFlow = Omit<Flow, "name"> & { name?: string }

export interface Queuejump {
  check: (flow: PluginFlow) => Promise<Result>
}

export const test = base.extend<{ queuejump: Queuejump }>({
  queuejump: async ({ browser }, use, testInfo) => {
    if (testInfo.timeout > 0) testInfo.setTimeout(Math.max(testInfo.timeout, 120_000))
    await use({
      check: async (input) => {
        const flow: Flow = { ...input, name: input.name ?? testInfo.title }
        const result = await check(browser, flow)
        for (const [index, finding] of result.findings.entries()) {
          if (!finding.screenshot) continue
          await testInfo.attach(`late reply ${index + 1}`, { body: finding.screenshot, contentType: "image/png" })
        }
        const text = describe(result)
        if (result.findings.some((finding) => finding.verdict === "bug")) throw new QueuejumpError(text)
        if (result.findings.length > 0) testInfo.annotations.push({ type: "queuejump unsure", description: text })
        if (result.schedules === 0) testInfo.annotations.push({ type: "queuejump", description: "No reply could be late, so nothing was tested" })
        return result
      },
    })
  },
})

export { expect } from "@playwright/test"
