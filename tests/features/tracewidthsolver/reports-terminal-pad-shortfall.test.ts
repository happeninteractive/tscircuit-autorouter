import { expect, test } from "bun:test"
import { solveWidths } from "./solveWidths"

test("a trace necked to fit its own end pad says so", () => {
  const solver = solveWidths({
    obstacles: [
      {
        type: "rect",
        layers: ["top"],
        center: { x: 0, y: 0 },
        width: 0.5,
        height: 0.2,
        obstacleId: "own_pad",
        connectedTo: ["a"],
      },
    ],
  })

  expect(solver.widthShortfalls.length).toBeGreaterThan(0)
  expect(
    solver.widthShortfalls.every(
      (shortfall) => shortfall.reason === "terminal_pad",
    ),
  ).toBe(true)
  expect(solver.widthShortfalls[0]!.start.x).toBeCloseTo(0)
})
