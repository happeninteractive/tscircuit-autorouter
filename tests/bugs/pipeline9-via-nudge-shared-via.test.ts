import { expect, test } from "bun:test"
import { nudgeViasForClearance } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/nudgeViasForClearance"
import type { HighDensityRoute } from "lib/types/high-density-types"

const route: HighDensityRoute = {
  connectionName: "a",
  traceThickness: 0.13,
  viaDiameter: 0.6,
  vias: [{ x: 1, y: 0 }],
  route: [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 1, y: 0, z: 1 },
    { x: 2, y: 0, z: 1 },
  ],
}

test("tries the moves of a via once, however many errors are beside it", () => {
  let evaluations = 0
  const errors = () => {
    evaluations++
    return Array.from({ length: 10 }, (_, i) => ({
      type: "pcb_pad_pad_clearance_error",
      center: { x: 1 + i * 0.01, y: 0 },
    }))
  }
  expect(nudgeViasForClearance([route], errors)).toEqual([route])
  // the first look, the look round the via before moving it, then 16 steps of 16 directions
  expect(evaluations).toBe(2 + 16 * 16)
})
