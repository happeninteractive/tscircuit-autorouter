import type { SimpleRouteJson } from "lib/types"

/** How far short of the clearance the router can come beside an obstacle that is not copper. */
const SHORTFALL = 0.1

/**
 * Grows the keep-outs and holes (obstacles joined to nothing), for a board that
 * asks for a clearance, so that traces end up that far from them.
 */
export const growUnconnectedObstacles = (
  srj: SimpleRouteJson,
): SimpleRouteJson => {
  if (srj.minTraceToPadEdgeClearance === undefined) return srj
  return {
    ...srj,
    obstacles: srj.obstacles.map((o) =>
      o.connectedTo.length > 0 || o.isCopperPour
        ? o
        : {
            ...o,
            width: o.width + 2 * SHORTFALL,
            height: o.height + 2 * SHORTFALL,
          },
    ),
  }
}
