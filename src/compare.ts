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
  const old = new Set(earlier.flatMap(all))
  const fromLateReply = (line: string) => line.length >= 4 && lateReply.includes(JSON.stringify(line).slice(1, -1))
  return { missing, extra, stale: extra.filter((line) => old.has(line) || fromLateReply(line)) }
}

export const isSame = (difference: Difference) =>
  difference.missing.length === 0 && difference.extra.length === 0
