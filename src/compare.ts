import type { Difference, Snapshot } from "./types.ts"

const template = (line: string) => line.replace(/\d+/g, "#")

function count(lines: string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1)
  return counts
}

function subtract(from: string[], remove: string[]): string[] {
  const left = count(remove)
  return from.filter((line) => {
    const available = left.get(line) ?? 0
    if (available > 0) left.set(line, available - 1)
    return available === 0
  })
}

const all = (snapshot: Snapshot) => [`url ${snapshot.url}`, ...snapshot.lines]

export function findNoise(baselines: Snapshot[]): Set<string> {
  const noise = new Set<string>()
  const first = baselines[0]
  if (!first) return noise
  for (const other of baselines.slice(1)) {
    for (const line of [...subtract(all(first), all(other)), ...subtract(all(other), all(first))]) {
      noise.add(template(line))
    }
  }
  return noise
}

export function compare(
  expected: Snapshot,
  actual: Snapshot,
  noise: Set<string>,
  earlier: Snapshot[],
  lateReply = "",
): Difference {
  const relevant = (lines: string[]) => lines.filter((line) => !noise.has(template(line)))
  const missing = relevant(subtract(all(expected), all(actual)))
  const extra = relevant(subtract(all(actual), all(expected)))
  if (missing.length === 0 && extra.length === 0) {
    const order = (snapshot: Snapshot) => relevant(all(snapshot)).join("\n")
    if (order(actual) === order(expected)) return { missing, extra, stale: [] }
    const moved = "the same text in a different order"
    return { missing, extra: [moved], stale: earlier.some((snapshot) => order(snapshot) === order(actual)) ? [moved] : [] }
  }
  const old = new Set(earlier.flatMap(all))
  const fromLateReply = (line: string) => line.length >= 4 && lateReply.includes(JSON.stringify(line).slice(1, -1))
  return { missing, extra, stale: extra.filter((line) => old.has(line) || fromLateReply(line)) }
}

const DETAIL = /^(field \d+|control|image|url) /

export const forPeople = (lines: string[]) => [
  ...lines.filter((line) => !DETAIL.test(line)),
  ...lines.filter((line) => DETAIL.test(line)),
]

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export const isSame = (difference: Difference) =>
  difference.missing.length === 0 && difference.extra.length === 0
