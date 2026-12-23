import { expect, test } from "bun:test"
import { nudgeViasForClearance } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/nudgeViasForClearance"
import type { HighDensityRoute } from "lib/types/high-density-types"

const route: HighDensityRoute = {
  connectionName: "a",
  traceThickness: 0.15,
  viaDiameter: 0.6,
  vias: [],
  route: [
    { x: 0, y: 0, z: 0 },
    { x: 4, y: 0, z: 0 },
  ],
}

/** A pad just below the middle of the track: the track has to pass y >= 0.08 there. */
const padError = (routes: HighDensityRoute[]) => {
  const path = routes[0]!.route
  const i = path.findIndex((p) => p.x >= 2)
  const [a, b] = [path[i - 1]!, path[i]!]
  const y = a.y + ((b.y - a.y) * (2 - a.x)) / (b.x - a.x)
  return y >= 0.08
    ? []
    : [{ type: "pcb_pad_trace_clearance_error", center: { x: 2, y } }]
}

test("bends a track away from a pad it passes too close to", () => {
  const [out] = nudgeViasForClearance([route], padError)
  expect(padError([out!])).toEqual([])
  expect(out!.route[0]).toEqual({ x: 0, y: 0, z: 0 })
  expect(out!.route.at(-1)).toEqual({ x: 4, y: 0, z: 0 })
  expect(route.route).toHaveLength(2)
})
