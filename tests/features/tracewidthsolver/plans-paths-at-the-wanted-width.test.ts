import { expect, test } from "bun:test"
import { AutoroutingPipelineSolver9_PreloadedTraceGraph } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/AutoroutingPipelineSolver9_PreloadedTraceGraph"
import { twoNetsThroughGap } from "./twoNetsThroughGap"

test("path search keeps room for the wanted width, up to twice the minimum", () => {
  const planned = [false, true].map((planAtNominalWidth) => {
    const solver = new AutoroutingPipelineSolver9_PreloadedTraceGraph(
      structuredClone(twoNetsThroughGap),
      { planAtNominalWidth },
    )
    solver.solve()
    expect(solver.failed).toBe(false)
    return [
      ...new Set(
        solver.highDensityRouteSolver!.routes.map((r) => r.traceThickness),
      ),
    ]
  })

  expect(planned).toEqual([[0.15], [0.3]])
})
