import type { Browser } from "playwright-core"
import { compare, findNoise, isSame } from "./compare.ts"
import { DEFAULT_SETTLE, QueuejumpError, runFlow, type RunResult } from "./run.ts"
import { planSchedules } from "./schedule.ts"
import type { Attempt, Finding, Flow, Result, Schedule, Snapshot } from "./types.ts"

const SLOW_SETTLE = 1200
const NOTHING = { missing: [], extra: [], stale: [] }

export interface Baseline {
  runs: RunResult[]
  final: Snapshot
  earlier: Snapshot[]
  noise: Set<string>
  finals: Snapshot[]
  widened?: Promise<void>
}

async function widen(browser: Browser, flow: Flow, baseline: Baseline): Promise<void> {
  const more = await recordBaseline(browser, flow)
  baseline.finals.push(...more.finals)
  baseline.noise = findNoise(baseline.finals)
}

export async function recordBaseline(browser: Browser, flow: Flow, times = 3): Promise<Baseline> {
  const runs = await Promise.all(Array.from({ length: times }, (_, index) => runFlow(browser, flow, null, index === 0)))
  const failed = runs.find((run) => run.expectFailure)
  if (failed) throw new QueuejumpError(`The flow already fails in normal order: ${failed.expectFailure}`)
  const finals = runs.map((run) => run.snapshots.at(-1)).filter((snapshot) => snapshot !== undefined)
  const final = finals[0]
  if (!final) throw new QueuejumpError("The flow has no steps")
  return { runs, final, earlier: runs[0]?.snapshots.slice(0, -1) ?? [], noise: findNoise(finals), finals }
}

export async function attempt(
  browser: Browser,
  flow: Flow,
  baseline: Baseline,
  schedule: Schedule,
): Promise<Attempt> {
  const run = await runFlow(browser, flow, schedule, true)
  if (run.outcome === "blocked") return { outcome: "blocked", difference: NOTHING, reason: "" }
  const actual = run.snapshots.at(-1)
  if (!actual) return { outcome: "blocked", difference: NOTHING, reason: "" }
  const judge = () => compare(baseline.final, actual, baseline.noise, baseline.earlier, run.lateReply)
  let difference = judge()
  if (!flow.expect && !isSame(difference)) {
    baseline.widened ??= widen(browser, flow, baseline)
    await baseline.widened
    difference = judge()
  }
  const screenshot = run.screenshot
  if (run.expectFailure) return { outcome: "broken", difference, reason: `Your rule failed: ${run.expectFailure}`, screenshot }
  if (flow.expect || isSame(difference)) {
    return { outcome: run.outcome === "cancelled" ? "cancelled" : "same", difference, reason: "" }
  }
  if (difference.stale.length > 0) {
    return { outcome: "broken", difference, reason: "The page ended up showing old data", screenshot }
  }
  return { outcome: "changed", difference, reason: "The page ended up different, but not clearly wrong", screenshot }
}

async function prepare(browser: Browser, flow: Flow) {
  const baseline = await recordBaseline(browser, flow)
  const [first, ...others] = baseline.runs
  const requests = (first?.requests ?? []).filter((request) =>
    others.every((run) => run.requests.some((other) => other.key === request.key)),
  )
  return { flow, baseline, first, requests, schedules: planSchedules(requests, flow.steps.length) }
}

export async function check(browser: Browser, input: Flow, confirmations = 3): Promise<Result> {
  const started = Date.now()
  let prepared = await prepare(browser, input)
  if (prepared.schedules.length === 0 && input.settle === undefined && input.steps.length > 1) {
    prepared = await prepare(browser, { ...input, settle: SLOW_SETTLE })
  }
  const { flow, baseline, first, requests, schedules } = prepared
  const skipped: Result["skipped"] = []
  const findings: Finding[] = []

  for (const schedule of schedules) {
    const request = requests.find((candidate) => candidate.key === schedule.late)
    if (!request || findings.some((finding) => finding.schedule.late === schedule.late && finding.verdict === "bug")) continue
    const initial = await attempt(browser, flow, baseline, schedule)
    if (initial.outcome === "same") continue
    if (initial.outcome === "cancelled" || initial.outcome === "blocked") {
      skipped.push({ schedule, why: initial.outcome })
      continue
    }
    const repeats = await Promise.all(
      Array.from({ length: confirmations - 1 }, () => attempt(browser, flow, baseline, schedule)),
    )
    const repeated = 1 + repeats.filter((repeat) => repeat.outcome === initial.outcome).length
    findings.push({
      verdict: initial.outcome === "broken" && repeated === confirmations ? "bug" : "unsure",
      schedule,
      request,
      repeated,
      attempts: confirmations,
      difference: initial.difference,
      reason: initial.reason,
      expected: first?.screenshot,
      screenshot: initial.screenshot,
    })
  }

  return {
    flow: flow.name,
    browser: browser.version(),
    settle: flow.settle ?? DEFAULT_SETTLE,
    requests,
    schedules: schedules.length,
    skipped,
    blockedWrites: first?.blockedWrites ?? [],
    findings,
    milliseconds: Date.now() - started,
  }
}
