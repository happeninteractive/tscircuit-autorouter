import { expect, test } from "bun:test"
import { ConnectivityMap } from "circuit-json-to-connectivity-map"
import { TraceWidthSolver } from "lib/solvers/TraceWidthSolver/TraceWidthSolver"

/** A route starting on the end of a drawn track, which the router sees as a tiny rectangle. */
test("a trace never necks below the narrowest width at its end", () => {
  const solver = new TraceWidthSolver({
    hdRoutes: [
      {
        connectionName: "a",
        traceThickness: 0.15,
        viaDiameter: 0.6,
        vias: [],
        route: [
          { x: 0, y: 0, z: 0 },
          { x: 4, y: 0, z: 0 },
        ],
      },
    ],
    connection: [{ name: "a", nominalTraceWidth: 0.15, pointsToConnect: [] }],
    obstacles: [
      {
        type: "rect",
        layers: ["top"],
        center: { x: 0, y: 0 },
        width: 0.08,
        height: 0.08,
        connectedTo: ["a"],
      },
    ],
    connMap: new ConnectivityMap({ a: ["a"] }),
    minTraceWidth: 0.13,
    layerCount: 2,
  })
  solver.solve()
  const widths = solver.hdRoutesWithWidths[0]!.route.map(
    (p: any) => p.traceThickness ?? solver.hdRoutesWithWidths[0]!.traceThickness,
  )
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(0.13)
})
