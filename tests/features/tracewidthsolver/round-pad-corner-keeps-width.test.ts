import { expect, test } from "bun:test"
import { solveWidths } from "./solveWidths"

// Not met yet: round pads are measured as squares. Measuring them as round
// widens more traces, and the DRC repair that follows then leaves a trace too
// close to a hole on a dense board. The report names such a pad.
// The trace passes 0.2 mm above the corner of the pad's bounding square, and
// more than 1 mm from the round pad itself.
test.failing("a trace keeps its wanted width past the empty corner of a round pad", () => {
  const solver = solveWidths({
    obstacles: [
      {
        type: "rect",
        shape: "circle",
        layers: ["top"],
        center: { x: 2, y: -3.2 },
        width: 6,
        height: 6,
        connectedTo: ["b"],
      },
    ],
  })

  const widths = solver.hdRoutesWithWidths[0]!.route.map(
    (point) => point.traceThickness!,
  )
  // at x = 5 the pad's edge is more than 1 mm away; at x = 2 it is 0.2 mm
  const nearCorner = solver.hdRoutesWithWidths[0]!.route.filter(
    (point) => point.x > 4.4,
  )
  expect(nearCorner.every((point) => point.traceThickness === 0.4)).toBe(true)
  expect(Math.max(...widths)).toBeCloseTo(0.4)
})
