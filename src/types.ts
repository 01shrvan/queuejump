import type { Page } from "playwright-core"

export type Step = (page: Page) => Promise<unknown>

export interface Flow {
  name: string
  start: (page: Page) => Promise<unknown>
  steps: Step[]
  expect?: (page: Page) => Promise<unknown>
  allowHosts?: string[]
  reads?: RegExp[]
  ignore?: RegExp[]
  allowWrites?: boolean
  settle?: number
}

export interface RequestInfo {
  key: string
  method: string
  url: string
  step: number
  causedBy: string | null
}

export interface Schedule {
  late: string
  fromStep: number
  afterStep: number
}

export interface Snapshot {
  url: string
  lines: string[]
}

export interface Difference {
  missing: string[]
  extra: string[]
  stale: string[]
}

export type Outcome = "same" | "changed" | "broken" | "cancelled" | "blocked"

export interface Attempt {
  outcome: Outcome
  difference: Difference
  reason: string
  screenshot?: Buffer
}

export type Verdict = "bug" | "unsure"

export interface Finding {
  verdict: Verdict
  schedule: Schedule
  request: RequestInfo
  repeated: number
  attempts: number
  difference: Difference
  reason: string
  expected?: Buffer
  screenshot?: Buffer
}

export interface Result {
  flow: string
  browser: string
  settle: number
  requests: RequestInfo[]
  schedules: number
  skipped: { schedule: Schedule; why: "cancelled" | "blocked" }[]
  blockedWrites: string[]
  findings: Finding[]
  milliseconds: number
}
