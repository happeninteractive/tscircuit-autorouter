import { expect, test } from "bun:test"
import { AutoroutingPipelineSolver9_PreloadedTraceGraph } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/AutoroutingPipelineSolver9_PreloadedTraceGraph"
import type { SimpleRouteJson } from "lib/types"

const WANTED = 0.4
const pad = (x: number, y: number, net: string) => ({
  type: "rect" as const,
  layers: ["top"],
  center: { x, y },
  width: 0.5,
  height: 0.5,
  connectedTo: [net],
})

const srj: SimpleRouteJson = {
  layerCount: 2,
  minTraceWidth: 0.15,
  bounds: { minX: -10, maxX: 10, minY: -5, maxY: 5 },
  obstacles: [
    pad(-8, 0, "power"),
    pad(8, 0, "power"),
    {
      type: "rect",
      shape: "circle",
      layers: ["top", "bottom"],
      center: { x: 0, y: 2.5 },
      width: 4,
      height: 4,
      connectedTo: [],
    },
    // two walls leave a 0.5 mm gap the trace has to pass through
    ...[-2.75, 2.75].map((y) => ({
      type: "rect" as const,
      layers: ["top", "bottom"],
      center: { x: 4, y },
      width: 0.3,
      height: 5,
      connectedTo: [],
    })),
  ],
  connections: [
    {
      name: "power",
      nominalTraceWidth: WANTED,
      pointsToConnect: [
        { x: -8, y: 0, layer: "top" },
        { x: 8, y: 0, layer: "top" },
      ],
    },
  ],
}

test("every stretch of a routed trace has its wanted width or a reported reason", () => {
  const solver = new AutoroutingPipelineSolver9_PreloadedTraceGraph(srj)
  solver.solve()
  expect(solver.failed).toBe(false)

  const shortfalls = solver.getTraceWidthShortfalls()
  let length = 0
  let narrow = 0
  let unexplained = 0
  for (const trace of solver.getOutputSimplifiedPcbTraces()) {
    for (let i = 1; i < trace.route.length; i++) {
      const a = trace.route[i - 1]!
      const b = trace.route[i]!
      if (a.route_type !== "wire" || b.route_type !== "wire") continue
      const piece = Math.hypot(b.x - a.x, b.y - a.y)
      length += piece
      if (Math.max(a.width, b.width) >= WANTED - 1e-6) continue
      narrow += piece
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const explained = shortfalls.some(
        (s) =>
          Math.hypot(middle.x - s.start.x, middle.y - s.start.y) +
            Math.hypot(middle.x - s.end.x, middle.y - s.end.y) <
          s.length + 0.2,
      )
      if (!explained) unexplained += piece
    }
  }
  expect(length).toBeGreaterThan(15)
  expect(narrow).toBeGreaterThan(0)
  // the walls, and nothing else, narrow the trace
  expect(narrow).toBeLessThan(2)
  expect(shortfalls.map((s) => s.reason)).toContain("obstacle")
  expect(unexplained).toBeCloseTo(0)
})
