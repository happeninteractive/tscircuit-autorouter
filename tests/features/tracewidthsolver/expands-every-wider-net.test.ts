import { expect, test } from "bun:test"
import { getPowerTraceExpansionConnectionNames } from "lib/autorouter-pipelines/AutoroutingPipeline7_MultiGraph/getPowerTraceExpansionConnectionNames"
import type { SimpleRouteJson } from "lib/types"

test("nets a little wider than the minimum are selected only when asked", () => {
  const srj: SimpleRouteJson = {
    layerCount: 2,
    minTraceWidth: 0.15,
    bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
    obstacles: [],
    connections: [0.15, 0.25, 0.4].map((nominalTraceWidth) => ({
      name: `net${nominalTraceWidth}`,
      nominalTraceWidth,
      pointsToConnect: [],
    })),
  }

  expect(getPowerTraceExpansionConnectionNames(srj)).toEqual(["net0.4"])
  expect(getPowerTraceExpansionConnectionNames(srj, true)).toEqual([
    "net0.25",
    "net0.4",
  ])
})
