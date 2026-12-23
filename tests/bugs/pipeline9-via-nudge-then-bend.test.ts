import { expect, test } from "bun:test"
import { nudgeViasForClearance } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/nudgeViasForClearance"
import type { HighDensityRoute } from "lib/types/high-density-types"

const routes: HighDensityRoute[] = [
  {
    connectionName: "a",
    traceThickness: 0.15,
    viaDiameter: 0.6,
    vias: [{ x: 0, y: 0 }],
    route: [
      { x: -3, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: 3, y: 0, z: 1 },
    ],
  },
  {
    connectionName: "b",
    traceThickness: 0.15,
    viaDiameter: 0.6,
    vias: [],
    route: [
      { x: -3, y: 0.6, z: 0 },
      { x: 3, y: 0.6, z: 0 },
    ],
  },
]

/** A pad below the via, and a track above it that the via runs into once moved. */
const errorsIn = (r: HighDensityRoute[]) => {
  const via = r[0]!.vias[0]!
  if (via.y < 0.1)
    return [{ type: "pcb_pad_pad_clearance_error", center: { x: 0, y: -0.3 } }]
  const path = r[1]!.route
  const i = path.findIndex((p) => p.x >= via.x)
  const [a, b] = [path[i - 1]!, path[i]!]
  const y = a.y + ((b.y - a.y) * (via.x - a.x)) / (b.x - a.x)
  return y >= via.y + 0.52
    ? []
    : [{ type: "pcb_via_trace_clearance_error", center: { x: via.x, y: via.y } }]
}

test("moves a via off a pad and bends the track it then runs into", () => {
  expect(errorsIn(nudgeViasForClearance(routes, errorsIn))).toEqual([])
})
