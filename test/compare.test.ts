import { expect, test } from "vitest"
import { compare, findNoise, isSame } from "../src/compare.ts"
import { planSchedules } from "../src/schedule.ts"
import type { RequestInfo, Snapshot } from "../src/types.ts"

const page = (...lines: string[]): Snapshot => ({ url: "http://localhost/", lines })
const request = (step: number): RequestInfo => ({ key: `${step}`, method: "GET", url: "/", step, causedBy: null })

test("text that changes between normal runs is ignored", () => {
  const noise = findNoise([page("Time 10", "Orders"), page("Time 11", "Orders")])
  expect(isSame(compare(page("Time 10", "Orders"), page("Time 99", "Orders"), noise, []))).toBe(true)
})

test("a changed number is reported when normal runs agree on it", () => {
  const noise = findNoise([page("Total 5"), page("Total 5")])
  expect(compare(page("Total 5"), page("Total 9"), noise, []).extra).toEqual(["Total 9"])
})

test("data from an earlier step is marked as old", () => {
  const difference = compare(page("postgres"), page("sqlite"), new Set(), [page("sqlite")])
  expect(difference).toEqual({ missing: ["postgres"], extra: ["sqlite"], stale: ["sqlite"] })
})

test("data that only the late reply contains is marked as old", () => {
  const difference = compare(page("Pune one"), page("Delhi one"), new Set(), [], '{"items":["Delhi one"]}')
  expect(difference.stale).toEqual(["Delhi one"])
})

test("going back to an older order is marked as old", () => {
  const difference = compare(page("b", "a"), page("a", "b"), new Set(), [page("a", "b")])
  expect(difference.stale).toEqual(["the same text in a different order"])
})

test("repeated lines are counted", () => {
  expect(compare(page("item"), page("item", "item"), new Set(), []).extra).toEqual(["item"])
})

test("a reply can only be late past a later step", () => {
  const plans = planSchedules([request(0), request(1), request(2)], 3)
  expect(plans.map((plan) => [plan.fromStep, plan.afterStep])).toEqual([[0, 1], [1, 2], [0, 2]])
})
