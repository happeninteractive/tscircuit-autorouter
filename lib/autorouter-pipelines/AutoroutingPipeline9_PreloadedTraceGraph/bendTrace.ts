import type { HighDensityRoute } from "lib/types/high-density-types"

export type TraceSpot = {
  route: number
  segment: number
  x: number
  y: number
}

/** How far a track may pass from a reported error centre to be the one meant. */
const REACH = 0.4
const END = 0.02

/** The nearest point of each track segment that passes the error centre, nearest first. */
export const traceSpotsNear = (
  routes: HighDensityRoute[],
  center: { x: number; y: number },
  reach = REACH,
): TraceSpot[] =>
  routes
    .flatMap((r, route) =>
      r.route.slice(1).flatMap((b, segment) => {
        const a = r.route[segment]!
        const [dx, dy] = [b.x - a.x, b.y - a.y]
        const length = Math.hypot(dx, dy)
        if (a.z !== b.z || length < 2 * END) return []
        const along = (center.x - a.x) * dx + (center.y - a.y) * dy
        // kept off the ends of the whole route, which have to stay on their pads
        const low = segment === 0 ? END / length : 0
        const high = segment === r.route.length - 2 ? 1 - END / length : 1
        const t = Math.max(low, Math.min(high, along / length ** 2))
        const spot = { route, segment, x: a.x + t * dx, y: a.y + t * dy }
        const d = Math.hypot(spot.x - center.x, spot.y - center.y)
        return d < reach ? [{ spot, d }] : []
      }),
    )
    .sort((a, b) => a.d - b.d)
    .slice(0, 2)
    .map(({ spot }) => spot)

/** The routes with a corner at `spot` moved to (x, y). */
export const bendTrace = (
  routes: HighDensityRoute[],
  spot: TraceSpot,
  x: number,
  y: number,
): HighDensityRoute[] =>
  routes.map((r, i) => {
    if (i !== spot.route) return r
    const a = r.route[spot.segment]!
    const b = r.route[spot.segment + 1]!
    const corner = [a, b].find((p) => Math.hypot(p.x - spot.x, p.y - spot.y) < END)
    const isEnd = corner === r.route[0] || corner === r.route.at(-1)
    const isVia = corner && r.vias.some((v) => v.x === corner.x && v.y === corner.y)
    const route = [...r.route]
    if (corner && !isEnd && !isVia) route[route.indexOf(corner)] = { ...corner, x, y }
    else route.splice(spot.segment + 1, 0, { x, y, z: a.z })
    return { ...r, route }
  })
