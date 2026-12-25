import { expect, test } from "bun:test"
import { solveWidths } from "./solveWidths"

test("a trace narrowed by another net's trace and via names that net", () => {
  const solver = solveWidths({
    otherRoutes: [
      {
        connectionName: "b",
        traceThickness: 0.15,
        viaDiameter: 0.6,
        vias: [{ x: 8, y: 0.55 }],
        route: [
          { x: 2, y: 0.3, z: 0 },
          { x: 4, y: 0.3, z: 0 },
        ],
      },
    ],
  })

  const found = solver.widthShortfalls
    .filter((shortfall) => shortfall.connectionName === "a")
    .map((shortfall) => [shortfall.reason, shortfall.blockedBy])
  expect(found).toEqual([
    ["trace", "b"],
    ["via", "b"],
  ])
})
