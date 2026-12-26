import type { SimpleRouteJson } from "lib/types"

const WANTED = 0.4
const pad = (x: number, y: number, net: string) => ({
  type: "rect" as const,
  layers: ["top"],
  center: { x, y },
  width: 0.4,
  height: 0.4,
  connectedTo: [net],
})

/**
 * Two nets wanting 0.4 mm through a 1.4 mm gap between walls. Two such traces
 * and their three 0.15 mm clearances need 1.25 mm, so both fit at full width.
 */
export const twoNetsThroughGap: SimpleRouteJson = {
  layerCount: 1,
  minTraceWidth: 0.15,
  bounds: { minX: -8, maxX: 8, minY: -5, maxY: 5 },
  obstacles: [
    ...["a", "b"].flatMap((net, i) => [
      pad(-6, 3 * i - 1.5, net),
      pad(6, 3 * i - 1.5, net),
    ]),
    ...[-3.2, 3.2].map((y) => ({
      type: "rect" as const,
      layers: ["top"],
      center: { x: 0, y },
      width: 2,
      height: 5,
      connectedTo: [],
    })),
  ],
  connections: ["a", "b"].map((name, i) => ({
    name,
    nominalTraceWidth: WANTED,
    pointsToConnect: [
      { x: -6, y: 3 * i - 1.5, layer: "top" },
      { x: 6, y: 3 * i - 1.5, layer: "top" },
    ],
  })),
}
