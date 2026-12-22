import { expect, test } from "bun:test"
import { nudgeViasForClearance } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/nudgeViasForClearance"
import type { HighDensityRoute } from "lib/types/high-density-types"

const route = (): HighDensityRoute => ({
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
})

/** A pad edge at y = -0.4: the via centre has to be at y >= 0.05. */
const padError = (routes: HighDensityRoute[]) => {
  const via = routes[0]!.vias[0]!
  return via.y >= 0.05
    ? []
    : [{ type: "pcb_pad_pad_clearance_error", center: { x: via.x, y: via.y } }]
}

test("moves a via that is too close, with the trace ends joined to it", () => {
  const input = [route()]
  const [out] = nudgeViasForClearance(input, padError)
  expect(padError([out!])).toEqual([])
  const via = out!.vias[0]!
  expect(out!.route[1]).toEqual({ ...via, z: 0 })
  expect(out!.route[2]).toEqual({ ...via, z: 1 })
  expect(out!.route[0]).toEqual({ x: 0, y: 0, z: 0 })
  expect(out!.route[3]).toEqual({ x: 2, y: 0, z: 1 })
  expect(input[0]!.vias[0]).toEqual({ x: 1, y: 0 })
})

test("leaves routes alone when no move lowers the error count", () => {
  const input = [route()]
  const stuck = () => [
    { type: "pcb_pad_pad_clearance_error", center: { x: 1, y: 0 } },
  ]
  expect(nudgeViasForClearance(input, stuck)).toEqual(input)
})

test("never moves a via that ends a route", () => {
  const input = [route()]
  input[0]!.route = input[0]!.route.slice(0, 3)
  expect(nudgeViasForClearance(input, padError)).toEqual(input)
})
