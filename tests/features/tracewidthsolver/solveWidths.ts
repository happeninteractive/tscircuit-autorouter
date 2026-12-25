import { ConnectivityMap } from "circuit-json-to-connectivity-map"
import { TraceWidthSolver } from "lib/solvers/TraceWidthSolver/TraceWidthSolver"
import type { Obstacle } from "lib/types"
import type { HighDensityRoute } from "lib/types/high-density-types"

/** Widens a straight 10 mm trace of net "a", wanting 0.4 mm, past the given copper of other nets. */
export const solveWidths = ({
  obstacles = [],
  otherRoutes = [],
}: {
  obstacles?: Obstacle[]
  otherRoutes?: HighDensityRoute[]
}): TraceWidthSolver => {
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
      ...otherRoutes,
    ],
    connection: [{ name: "a", nominalTraceWidth: 0.4, pointsToConnect: [] }],
    obstacles,
    connMap: new ConnectivityMap({ a: ["a"], b: ["b"] }),
    minTraceWidth: 0.15,
    obstacleMargin: 0.15,
    layerCount: 2,
  })
  solver.solve()
  return solver
}
