import { expect, test } from "bun:test"
import { AutoroutingPipelineSolver9_PreloadedTraceGraph } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/AutoroutingPipelineSolver9_PreloadedTraceGraph"
import { twoNetsThroughGap } from "./twoNetsThroughGap"

test("two nets that fit a gap at full width are routed at it", () => {
  const solver = new AutoroutingPipelineSolver9_PreloadedTraceGraph(
    structuredClone(twoNetsThroughGap),
    { planAtNominalWidth: true },
  )
  solver.solve()

  expect(solver.getNarrowStretches()).toEqual([])
})
