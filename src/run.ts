import type { Browser, Page, Request, Route } from "playwright-core"
import type { Flow, RequestInfo, Schedule, Snapshot } from "./types.ts"

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"])
const SAFE = new Set(["GET", "HEAD", "OPTIONS"])

export const DEFAULT_SETTLE = 300

export class QueuejumpError extends Error {}

interface Held {
  route: Route
  response: ReturnType<Route["fetch"]>
  key: string
}

const signature = (request: Request) => {
  const { pathname, search } = new URL(request.url())
  return `${request.method()} ${pathname}${search} ${request.postData() ?? ""}`
}

export interface RunResult {
  requests: RequestInfo[]
  snapshots: Snapshot[]
  outcome: "finished" | "cancelled" | "blocked"
  expectFailure: string | null
  lateReply: string
  blockedWrites: string[]
  screenshot?: Buffer
}

export async function takeSnapshot(page: Page): Promise<Snapshot> {
  return page.evaluate(() => {
    const fields = [...document.querySelectorAll("input, textarea, select")].flatMap((element, index) => {
      const field = element as HTMLInputElement
      if (field.type === "password" || field.type === "hidden") return []
      const checked = field.type === "checkbox" || field.type === "radio"
      const label = field.getAttribute("aria-label") ?? field.name ?? field.id ?? ""
      return [`field ${index} ${label} = ${checked ? field.checked : field.value}`]
    })
    const visible = (element: Element) => element.getClientRects().length > 0
    const controls = [...document.querySelectorAll("button, input, select, textarea")].filter(visible).map((element) => {
      const control = element as HTMLInputElement
      const button = control.tagName === "BUTTON" || ["button", "submit"].includes(control.type)
      const label = control.getAttribute("aria-label") ?? (button ? control.innerText || control.value : control.name || control.id)
      return `control ${label.trim()} ${control.matches(":disabled") ? "off" : "on"}`
    })
    const images = [...document.images].filter(visible).map((image) => `image ${image.alt} ${image.currentSrc.split("?")[0]?.slice(0, 200)}`)
    const text = document.body.innerText.split("\n").map((line) => line.trim()).filter(Boolean)
    return { url: location.href, lines: [...fields, ...controls, ...images, ...text] }
  })
}

const readable = (snapshot: Snapshot) => JSON.stringify(snapshot).replace(/\d+/g, "#")

export async function runFlow(
  browser: Browser,
  flow: Flow,
  schedule: Schedule | null,
  capture = false,
): Promise<RunResult> {
  const context = await browser.newContext({ serviceWorkers: "block" })
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  page.setDefaultNavigationTimeout(30000)
  const quiet = flow.settle ?? DEFAULT_SETTLE
  const requests: RequestInfo[] = []
  const seen = new Map<string, number>()
  const aborted = new Set<Request>()
  const allowed = new Set([...LOCAL, ...(flow.allowHosts ?? [])])
  let step = -1
  let inFlight = 0
  let lastActivity = Date.now()
  let lastDelivered: string | null = null
  let lateReply = ""
  let cancelled = false
  let problem: QueuejumpError | null = null
  const held: Held[] = []
  const blockedWrites = new Set<string>()
  const explain = (error: unknown) => {
    if (problem) return problem
    if (blockedWrites.size === 0) return error
    const message = error instanceof Error ? error.message : String(error)
    return new QueuejumpError(`${message}\nThese were blocked before they were sent, which may be why: ${[...blockedWrites].join(", ")}. Set allowWrites if the flow needs them.`)
  }

  page.on("requestfailed", (request) => aborted.add(request))

  const deliver = async (route: Route, pending: ReturnType<Route["fetch"]>, key: string) => {
    try {
      const response = await pending
      lastDelivered = key
      await route.fulfill({ response })
    } catch {
      await route.abort().catch(() => undefined)
    }
  }

  await context.route("**/*", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const main = request.isNavigationRequest() && request.frame() === page.mainFrame()
    if (main && !allowed.has(url.hostname)) {
      problem = new QueuejumpError(`${url.hostname} is not allowed. Add it to allowHosts if you have permission to test it.`)
      return route.abort()
    }
    if ((flow.ignore ?? []).some((pattern) => pattern.test(request.url()))) return route.abort()
    const readOnly = SAFE.has(method) || (flow.reads ?? []).some((pattern) => pattern.test(request.url()))
    if (!readOnly && !flow.allowWrites) {
      blockedWrites.add(`${method} ${url.origin}${url.pathname}`)
      if (step >= 0 && ["fetch", "xhr"].includes(request.resourceType())) {
        problem = new QueuejumpError(`Blocked ${method} ${url.origin}${url.pathname} before it was sent. Set allowWrites, list it in reads if it only reads data, or in ignore if it is not needed, such as analytics.`)
      }
      return route.abort()
    }
    if (step < 0 || !["fetch", "xhr"].includes(request.resourceType())) return route.continue()

    lastActivity = Date.now()
    const identity = `${step} ${signature(request)}`
    const occurrence = (seen.get(identity) ?? 0) + 1
    seen.set(identity, occurrence)
    const key = `${identity} #${occurrence}`
    requests.push({ key, method, url: request.url(), step, causedBy: lastDelivered })
    const response = route.fetch()
    response.catch(() => undefined)
    if (schedule?.late === key) {
      held.push({ route, response, key })
      return
    }
    const previous = held.at(-1)?.route.request()
    if (previous && signature(previous) === signature(request)) {
      await new Promise((resolve) => setTimeout(resolve, 30))
      if (aborted.has(previous)) {
        held.push({ route, response, key })
        return
      }
    }
    inFlight++
    await deliver(route, response, key)
    inFlight--
    lastActivity = Date.now()
  })

  const settle = async (needed = quiet) => {
    const limit = Date.now() + 5000
    let previous = ""
    let stableSince = Date.now()
    while (Date.now() < limit) {
      if (problem) throw problem
      const current = readable(await takeSnapshot(page))
      if (current !== previous) {
        previous = current
        stableSince = Date.now()
      }
      const now = Date.now()
      if (inFlight === 0 && now - lastActivity >= needed && now - stableSince >= needed) return
      await page.waitForTimeout(50)
    }
  }

  const snapshots: Snapshot[] = []
  const finish = async (outcome: RunResult["outcome"], expectFailure: string | null = null): Promise<RunResult> => ({
    requests,
    snapshots,
    outcome,
    expectFailure,
    lateReply,
    blockedWrites: [...blockedWrites],
    screenshot: capture ? await page.screenshot() : undefined,
  })

  try {
    try {
      await flow.start(page)
    } catch (error) {
      throw explain(error)
    }
    await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => undefined)
    if (problem) throw problem
    for (const [index, action] of flow.steps.entries()) {
      step = index
      lastDelivered = null
      lastActivity = Date.now()
      try {
        await action(page)
      } catch (error) {
        if (problem) throw problem
        if (held.length > 0) return await finish("blocked")
        throw explain(error)
      }
      await settle()
      if (schedule?.afterStep === index) {
        if (held.length === 0) return await finish("blocked")
        const waiting = held.splice(0).filter((late) => !aborted.has(late.route.request()))
        cancelled = waiting.length === 0
        for (const late of waiting) {
          lateReply = await late.response.then((response) => response.text()).catch(() => "")
          await deliver(late.route, late.response, late.key)
        }
        lastActivity = Date.now()
        await settle()
      }
      if (index === flow.steps.length - 1) await settle(Math.max(quiet, 800))
      snapshots.push(await takeSnapshot(page))
    }
    let failure: string | null = null
    if (flow.expect) {
      try {
        if ((await flow.expect(page)) === false) failure = "expect returned false"
      } catch (error) {
        failure = error instanceof Error ? (error.message.split("\n")[0] ?? "expect failed") : String(error)
      }
    }
    return await finish(cancelled ? "cancelled" : "finished", failure)
  } finally {
    await context.close()
  }
}
