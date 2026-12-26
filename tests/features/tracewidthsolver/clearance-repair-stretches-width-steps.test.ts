import { expect, test } from "bun:test"
import { GlobalDrcForceImproveSolver } from "high-density-repair03/lib"
import type { SimpleRouteJson } from "lib/types"

const point = (x: number, traceThickness: number) => ({
  x,
  y: 0,
  z: 0,
  traceThickness,
})
const connection = (name: string, from: number, to: number, y: number) => ({
  name,
  pointsToConnect: [
    { x: from, y, layer: "top" },
    { x: to, y, layer: "top" },
  ],
})

/**
 * The clearance repair runs after the width solver. It moves route points to
 * make room and each point keeps its width, so the two ends of a width step can
 * be pulled apart. That leaves a long segment with a different width at each end,
 * drawn at the width of its first point, which was not measured for that length.
 * This test records that behaviour. Change it when the repair keeps steps short.
 */
test("the clearance repair pulls the two ends of a width step apart", () => {
  // 0.25 mm stepping down to 0.15 mm across 0.05 mm segments
  const stepped = [
    point(-5, 0.25),
    point(-0.05, 0.25),
    point(0, 0.2),
    point(0.05, 0.15),
    point(5, 0.15),
  ]
  const srj: SimpleRouteJson = {
    layerCount: 2,
    minTraceWidth: 0.15,
    minTraceToPadEdgeClearance: 0.15,
    bounds: { minX: -6, maxX: 6, minY: -3, maxY: 3 },
    obstacles: [],
    connections: [connection("a", -5, 5, 0), connection("b", 1, 2, 0.1)],
  }
  const solver = new GlobalDrcForceImproveSolver({
    srj: srj as any,
    hdRoutes: [
      {
        connectionName: "a",
        traceThickness: 0.15,
        viaDiameter: 0.6,
        vias: [],
        route: stepped,
      },
      // another net 0.1 mm away, which the repair has to push clear of
      {
        connectionName: "b",
        traceThickness: 0.15,
        viaDiameter: 0.6,
        vias: [],
        route: [
          { x: 1, y: 0.1, z: 0 },
          { x: 2, y: 0.1, z: 0 },
        ],
      },
    ],
    maxIterations: 16,
    effort: 1,
  })
  solver.solve()
  const route: Array<{ x: number; y: number; traceThickness?: number }> =
    solver.getOutput()[0]!.route

  const longestStep = Math.max(
    ...route.slice(1).map((end, i) => {
      const start = route[i]!
      if (start.traceThickness === end.traceThickness) return 0
      return Math.hypot(end.x - start.x, end.y - start.y)
    }),
  )
  expect(longestStep).toBeGreaterThan(0.3)
})
