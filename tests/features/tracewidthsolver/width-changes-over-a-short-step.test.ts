import { expect, test } from "bun:test"
import { solveWidths } from "./solveWidths"

// A segment whose two ends differ in width is drawn at one of them, so the
// width solver must keep such segments short.
test("the width solver changes width only across very short segments", () => {
  const solver = solveWidths({
    obstacles: [-0.4, 0.4].map((y) => ({
      type: "rect" as const,
      layers: ["top"],
      center: { x: 5, y },
      width: 0.3,
      height: 0.3,
      connectedTo: ["b"],
    })),
  })
  const route = solver.hdRoutesWithWidths[0]!.route

  const steps = route.slice(1).flatMap((end, i) => {
    const start = route[i]!
    if (start.traceThickness === end.traceThickness) return []
    return [Math.hypot(end.x - start.x, end.y - start.y)]
  })
  expect(steps.length).toBeGreaterThan(0)
  expect(Math.max(...steps)).toBeLessThanOrEqual(0.1)
})
