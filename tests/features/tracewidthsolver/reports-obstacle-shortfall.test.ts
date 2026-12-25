import { expect, test } from "bun:test"
import { solveWidths } from "./solveWidths"

test("a trace narrowed by pads says which pad and how much room there was", () => {
  const solver = solveWidths({
    obstacles: [-0.4, 0.4].map((y) => ({
      type: "rect" as const,
      layers: ["top"],
      center: { x: 5, y },
      width: 0.3,
      height: 0.3,
      obstacleId: y < 0 ? "lower_pad" : "upper_pad",
      connectedTo: ["b"],
    })),
  })

  expect(solver.widthShortfalls).toHaveLength(1)
  const [shortfall] = solver.widthShortfalls
  expect(shortfall!.connectionName).toBe("a")
  expect(shortfall!.wantedWidth).toBe(0.4)
  expect(shortfall!.width).toBe(0.15)
  expect(shortfall!.reason).toBe("obstacle")
  expect(shortfall!.blockedBy).toEndWith("_pad")
  // 0.25 mm from the centre line to each pad, less the 0.15 mm margin, on both sides
  expect(shortfall!.widthThatFits).toBeCloseTo(0.2)
  expect(shortfall!.start.x).toBeLessThan(4.85)
  expect(shortfall!.end.x).toBeGreaterThan(5.15)
  expect(shortfall!.length).toBeLessThan(1.5)
})
