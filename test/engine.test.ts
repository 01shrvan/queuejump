import type { Browser } from "playwright-core"
import { afterAll, beforeAll, expect, test } from "vitest"
import { apps } from "../fixtures/apps.ts"
import { startServer } from "../fixtures/server.ts"
import { attempt, check, openBrowser, recordBaseline, type Flow } from "../src/index.ts"

let browser: Browser
let server: Awaited<ReturnType<typeof startServer>>

beforeAll(async () => {
  ;[browser, server] = await Promise.all([openBrowser(), startServer()])
}, 30000)

afterAll(async () => {
  await Promise.all([browser?.close(), server?.close()])
})

const app = (name: string) => {
  const found = apps.find((candidate) => candidate.name === name)
  if (!found) throw new Error(`no app called ${name}`)
  return found
}

test("finds the bug, and the same order passes after the fix", async () => {
  const result = await check(browser, server.flow(app("search"), "bug"))
  const finding = result.findings[0]
  expect(finding?.verdict).toBe("bug")
  expect(finding?.difference.stale).toContain("sqlite one")
  const fixed = server.flow(app("search"), "fix")
  const schedule = finding!.schedule
  expect((await attempt(browser, fixed, await recordBaseline(browser, fixed), schedule)).outcome).toBe("same")
}, 40000)

test("a cancelled request is not reported", async () => {
  const result = await check(browser, server.flow(app("tabs"), "fix"))
  expect(result.findings).toEqual([])
  expect(result.skipped.map((skip) => skip.why)).toEqual(["cancelled"])
}, 40000)

test("writes are blocked before they reach the server", async () => {
  const before = server.writes.length
  const flow: Flow = { ...server.flow(app("autosave"), "bug"), allowWrites: false }
  await expect(check(browser, flow)).rejects.toThrow(/Blocked POST/)
  expect(server.writes.length).toBe(before)
}, 40000)

test("hosts that are not allowed are never opened", async () => {
  const flow: Flow = { name: "outside", start: (page) => page.goto("https://example.com/"), steps: [async () => {}] }
  await expect(check(browser, flow)).rejects.toThrow(/example.com is not allowed/)
}, 40000)

test("the developer's rule decides when there is one", async () => {
  const strict = await check(browser, {
    ...server.flow(app("search"), "bug"),
    expect: async (page) => (await page.locator("li").first().textContent())?.startsWith("postgres"),
  })
  expect(strict.findings[0]?.verdict).toBe("bug")
  expect(strict.findings[0]?.reason).toMatch(/Your rule failed/)
  const relaxed = await check(browser, { ...server.flow(app("search"), "bug"), expect: async () => true })
  expect(relaxed.findings).toEqual([])
}, 60000)

test("a value that starts changing later is not blamed on the late reply", async () => {
  const flow = server.flow(app("search"), "fix")
  let visits = 0
  const result = await check(browser, {
    ...flow,
    start: async (page) => {
      await flow.start(page)
      const visit = ++visits
      await page.evaluate((text) => document.body.append(text), `${visit <= 3 ? 100 : 100 + visit} results`)
    },
  })
  expect(visits).toBeGreaterThan(4)
  expect(result.findings).toEqual([])
}, 40000)

test("an app that waits before searching is still tested", async () => {
  const flow = server.flow(app("search"), "bug")
  const result = await check(browser, {
    ...flow,
    start: async (page) => {
      await flow.start(page)
      await page.evaluate(() => {
        const box = document.querySelector("input")!
        const search = box.oninput as unknown as () => void
        let timer: ReturnType<typeof setTimeout>
        box.oninput = () => {
          clearTimeout(timer)
          timer = setTimeout(search, 700)
        }
      })
    },
  })
  expect(result.settle).toBe(1200)
  expect(result.findings[0]?.verdict).toBe("bug")
}, 60000)

test("a write blocked during start is named in the result", async () => {
  const flow = server.flow(app("search"), "fix")
  const result = await check(browser, {
    ...flow,
    start: async (page) => {
      await flow.start(page)
      await page.evaluate(() => fetch("/login", { method: "POST" }).catch(() => undefined))
    },
  })
  expect(result.blockedWrites).toEqual([expect.stringMatching(/^POST .*\/login$/)])
  expect(result.findings).toEqual([])
}, 60000)

test("a flow that is already broken is refused", async () => {
  const flow: Flow = { ...server.flow(app("search"), "fix"), expect: async () => false }
  await expect(check(browser, flow)).rejects.toThrow(/already fails in normal order/)
}, 40000)
