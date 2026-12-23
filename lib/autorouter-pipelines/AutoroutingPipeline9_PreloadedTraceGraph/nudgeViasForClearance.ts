import type { HighDensityRoute } from "lib/types/high-density-types"
import { bendTrace, traceSpotsNear } from "./bendTrace"

type ClearanceError = { type?: string; center?: { x: number; y: number } }

const STEP = 0.025
const MAX_STEPS = 16
const DIRECTIONS = 16
const BEND_STEP = 0.05
const BEND_STEPS = 4
const BEND_DIRECTIONS = 8
/** How far a reported error centre may be from the via that causes it. */
const SEARCH_RADIUS = 1

const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y) < 1e-6

/**
 * Moves vias that break a clearance by the smallest distance that lowers the
 * error count, taking the trace ends joined to them along, then bends traces
 * away from the errors that are left. Vias and traces at the end of a route stay
 * where they are.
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

  /** Takes the candidate if it has fewer errors. */
  const accept = (candidate: HighDensityRoute[]): boolean => {
    const candidateErrors = getErrors(candidate)
    if (candidateErrors.length >= errors.length) return false
    routes = candidate
    errors = candidateErrors
    return true
  }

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
            const x = via.x + step * STEP * Math.cos(angle)
            const y = via.y + step * STEP * Math.sin(angle)
            if (accept(move(via, x, y))) return true
          }
        }
      }
    }
    return false
  }

  /** Bends the trace that runs past an error away from it. */
  const bendOne = (): boolean => {
    for (const { center, type } of errors) {
      if (!center || !type?.includes("trace")) continue
      const key = `bend ${center.x},${center.y}`
      if (tried.has(key)) continue
      tried.add(key)
      for (const near of traceSpotsNear(routes, center)) {
        for (let step = 1; step <= BEND_STEPS; step++) {
          for (let i = 0; i < BEND_DIRECTIONS; i++) {
            const angle = (2 * Math.PI * i) / BEND_DIRECTIONS
            const x = near.x + step * BEND_STEP * Math.cos(angle)
            const y = near.y + step * BEND_STEP * Math.sin(angle)
            if (accept(bendTrace(routes, near, x, y))) return true
          }
        }
      }
    }
    return false
  }

  while (errors.length > 0 && (fixOne() || bendOne()));
  return routes
}
