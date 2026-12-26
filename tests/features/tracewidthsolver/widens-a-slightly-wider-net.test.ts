import { expect, test } from "bun:test"
import { AutoroutingPipelineSolver9_PreloadedTraceGraph } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/AutoroutingPipelineSolver9_PreloadedTraceGraph"
import { twoNetsThroughGap } from "./twoNetsThroughGap"

// Nets wanting 0.25 mm on a 0.15 mm board are less than twice the minimum, so
// only `expandEveryWiderNet` puts them through the widening pass.
test("a net a little wider than the minimum ends at its wanted width", () => {
  const srj = structuredClone(twoNetsThroughGap)
  for (const connection of srj.connections) connection.nominalTraceWidth = 0.25

  const [without, withExpansion] = [false, true].map((expandEveryWiderNet) => {
    const solver = new AutoroutingPipelineSolver9_PreloadedTraceGraph(
      structuredClone(srj),
      { expandEveryWiderNet },
    )
    solver.solve()
    return solver.getNarrowStretches()
  })

  expect(without!.length).toBeGreaterThan(0)
  expect(withExpansion).toEqual([])
})
