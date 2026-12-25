import { expect, test } from "bun:test"
import { ConnectivityMap } from "circuit-json-to-connectivity-map"
import { TraceWidthSolver } from "lib/solvers/TraceWidthSolver/TraceWidthSolver"
import type { Obstacle } from "lib/types"

/** Two pads of another net leaving a 0.5 mm gap, as between the pins of a fine-pitch chip. */
const pinsBesideTrace: Obstacle[] = [-0.4, 0.4].map((y) => ({
  type: "rect",
  layers: ["top"],
  center: { x: 5, y },
  width: 0.3,
  height: 0.3,
  connectedTo: ["b"],
}))

test("a trace keeps its wanted width except where there is no room for it", () => {
  const solver = new TraceWidthSolver({
    hdRoutes: [
      {
        connectionName: "a",
        traceThickness: 0.15,
        viaDiameter: 0.6,
        vias: [],
        route: [
          { x: 0, y: 0, z: 0 },
          { x: 10, y: 0, z: 0 },
        ],
      },
    ],
    connection: [{ name: "a", nominalTraceWidth: 0.4, pointsToConnect: [] }],
    obstacles: pinsBesideTrace,
    connMap: new ConnectivityMap({ a: ["a"], b: ["b"] }),
    minTraceWidth: 0.15,
    obstacleMargin: 0.15,
    layerCount: 2,
  })
  solver.solve()
  const route = solver.hdRoutesWithWidths[0]!.route
  const segments = route.slice(1).map((end, i) => {
    const start = route[i]!
    return {
      from: start.x,
      to: end.x,
      // Readers of a route differ on which end gives a segment its width, so take the wider.
      width: Math.max(start.traceThickness!, end.traceThickness!),
    }
  })

  // The gap is 0.5 mm, so only the minimum width keeps 0.15 mm on each side.
  for (const s of segments) {
    if (s.to > 4.85 && s.from < 5.15) expect(s.width).toBeCloseTo(0.15)
  }
  const wideLength = segments.reduce(
    (total, s) => total + (s.width > 0.39 ? s.to - s.from : 0),
    0,
  )
  expect(wideLength).toBeGreaterThan(8.5)
})
