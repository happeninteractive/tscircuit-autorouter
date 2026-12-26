import type { SimpleRouteConnection, SimplifiedPcbTraces } from "lib/types"

export interface NarrowStretch {
  connectionName: string
  wantedWidth: number
  width: number
  layer: string
  start: { x: number; y: number }
  end: { x: number; y: number }
  length: number
}

/**
 * The wire segments of `traces` narrower than their connection wants. A segment
 * is as wide as its first point, which is how it is manufactured.
 */
export const getNarrowStretches = (
  traces: SimplifiedPcbTraces,
  connections: SimpleRouteConnection[],
): NarrowStretch[] => {
  const wantedWidths = new Map(
    connections.map((c) => [c.name, c.nominalTraceWidth]),
  )
  return traces.flatMap((trace) => {
    const wantedWidth = wantedWidths.get(trace.connection_name)
    if (wantedWidth === undefined) return []
    return trace.route.slice(1).flatMap((end, i): NarrowStretch[] => {
      const start = trace.route[i]!
      if (start.route_type !== "wire" || end.route_type !== "wire") return []
      if (start.layer !== end.layer || start.width > wantedWidth - 1e-6) {
        return []
      }
      const length = Math.hypot(end.x - start.x, end.y - start.y)
      if (length < 1e-6) return []
      return [
        {
          connectionName: trace.connection_name,
          wantedWidth,
          width: start.width,
          layer: start.layer,
          start: { x: start.x, y: start.y },
          end: { x: end.x, y: end.y },
          length,
        },
      ]
    })
  })
}
