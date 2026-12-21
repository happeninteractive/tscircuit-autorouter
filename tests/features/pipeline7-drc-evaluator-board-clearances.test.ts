import { expect, test } from "bun:test"
import { getAutoroutingClearances } from "lib/autorouter-pipelines/AutoroutingPipeline7_MultiGraph/create-pipeline7-autorouting-drc-evaluator"

test("the autorouting DRC holds traces and vias to the board's clearances", () => {
  expect(
    getAutoroutingClearances({
      minTraceToPadEdgeClearance: 0.15,
      minViaEdgeToPadEdgeClearance: 0.15,
    }),
  ).toEqual({ traceClearance: 0.15, viaClearance: 0.15 })
})

test("a board that sets no clearance keeps 0.1 mm", () => {
  expect(getAutoroutingClearances({})).toEqual({
    traceClearance: 0.1,
    viaClearance: 0.1,
  })
})

test("a via is held at least to the trace clearance", () => {
  expect(
    getAutoroutingClearances({
      minTraceToPadEdgeClearance: 0.15,
      minViaEdgeToPadEdgeClearance: 0.1,
    }).viaClearance,
  ).toBe(0.15)
})
