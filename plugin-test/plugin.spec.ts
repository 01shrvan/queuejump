import type { Page } from "@playwright/test"
import { expect, test } from "../src/playwright.ts"

const steps = ["sqlite", "postgres"].map((text) => (page: Page) => page.getByRole("textbox").fill(text))

test("a late reply fails the test and says why", async ({ queuejump }) => {
  await expect(queuejump.check({ start: (page) => page.goto("/0/bug"), steps })).rejects.toThrow(/old data: sqlite one/)
  expect(test.info().attachments.map((attachment) => attachment.contentType)).toEqual(["image/png"])
})

test("a correct page passes", async ({ queuejump }) => {
  const result = await queuejump.check({ start: (page) => page.goto("/0/fix"), steps })
  expect(result.flow).toBe("a correct page passes")
  expect(result.schedules).toBe(1)
  expect(result.findings).toEqual([])
})
