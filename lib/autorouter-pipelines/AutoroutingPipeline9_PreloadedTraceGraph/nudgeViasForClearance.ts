import type { HighDensityRoute } from "lib/types/high-density-types"

type ClearanceError = { type?: string; center?: { x: number; y: number } }

const STEP = 0.025
const MAX_STEPS = 16
const DIRECTIONS = 16
/** How far a reported error centre may be from the via that causes it. */
const SEARCH_RADIUS = 1

const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y) < 1e-6

/**
 * Moves vias that break a clearance by the smallest distance that lowers the
 * error count, taking the trace ends joined to them along. Vias at the end of a
 * route stay where they are.
 */
export const nudgeViasForClearance = (
  hdRoutes: HighDensityRoute[],
  getErrors: (routes: HighDensityRoute[]) => ClearanceError[],
): HighDensityRoute[] => {
  let routes = hdRoutes
  let errors = getErrors(routes)
  const tried = new Set<string>()

  const move = (from: { x: number; y: number }, x: number, y: number) =>
    routes.map((r) => ({
      ...r,
      vias: r.vias.map((v) => (near(v, from) ? { ...v, x, y } : v)),
      route: r.route.map((p) => (near(p, from) ? { ...p, x, y } : p)),
    }))

  const isRouteEnd = (via: { x: number; y: number }) =>
    routes.some((r) =>
      [r.route[0], r.route.at(-1)].some((p) => p && near(p, via)),
    )

  const fixOne = (): boolean => {
    for (const { center } of errors) {
      if (!center) continue
      const distance = (v: { x: number; y: number }) =>
        Math.hypot(v.x - center.x, v.y - center.y)
      const vias = routes
        .flatMap((r) => r.vias)
        .filter((v) => distance(v) < SEARCH_RADIUS)
        .sort((a, b) => distance(a) - distance(b))
      for (const via of vias) {
        // the moves of a via are the same whichever error led to it
        const key = `${via.x},${via.y}`
        if (tried.has(key) || isRouteEnd(via)) continue
        tried.add(key)
        for (let step = 1; step <= MAX_STEPS; step++) {
          for (let i = 0; i < DIRECTIONS; i++) {
            const angle = (2 * Math.PI * i) / DIRECTIONS
            const candidate = move(
              via,
              via.x + step * STEP * Math.cos(angle),
              via.y + step * STEP * Math.sin(angle),
            )
            const candidateErrors = getErrors(candidate)
            if (candidateErrors.length < errors.length) {
              routes = candidate
              errors = candidateErrors
              return true
            }
          }
        }
      }
    }
    return false
  }

  while (errors.length > 0 && fixOne());
  return routes
}
