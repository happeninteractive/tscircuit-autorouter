import { expect, test } from "bun:test"
import { nudgeViasForClearance } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/nudgeViasForClearance"
import type { HighDensityRoute } from "lib/types/high-density-types"

const route = (name: string, y: number): HighDensityRoute => ({
  connectionName: name,
  traceThickness: 0.13,
  viaDiameter: 0.6,
  vias: [{ x: 1, y }],
  route: [
    { x: 0, y, z: 0 },
    { x: 1, y, z: 0 },
    { x: 1, y, z: 1 },
    { x: 2, y, z: 1 },
  ],
})

/** A pad edge below the via of route "a": its centre has to be at y >= 0.2. */
const padError = (routes: HighDensityRoute[]) => {
  const via = routes.find((r) => r.connectionName === "a")?.vias[0]
  return via && via.y < 0.2
    ? [{ type: "pcb_pad_pad_clearance_error", center: { x: via.x, y: via.y } }]
    : []
}

test("tries moves against the routes near the via, and confirms on the whole board", () => {
  const sizes: number[] = []
  const counted = (routes: HighDensityRoute[]) => {
    sizes.push(routes.length)
    return padError(routes)
  }
  const out = nudgeViasForClearance([route("a", 0), route("far", 30)], counted)
  expect(padError(out)).toEqual([])
  expect(out.map((r) => r.connectionName)).toEqual(["a", "far"])
  // the whole board once at the start, and once for the move that is taken
  expect(sizes.filter((n) => n === 2)).toHaveLength(2)
  expect(sizes.filter((n) => n === 1).length).toBeGreaterThan(10)
})
