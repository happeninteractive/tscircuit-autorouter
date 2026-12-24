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
/** How far a track may pass from the centre of a via it is too close to. */
const VIA_REACH = 0.6
/** A change can only make or clear errors against routes this close to it. */
const LOCAL_REACH = 2

const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y) < 1e-6

/**
 * Moves vias that break a clearance by the smallest distance that lowers the
 * error count, taking the trace ends joined to them along, then bends traces
 * away from the errors that are left, and last tries both together. Vias and traces at the end of a route stay
 * where they are.
 */
export const nudgeViasForClearance = (
  hdRoutes: HighDensityRoute[],
  getErrors: (routes: HighDensityRoute[]) => ClearanceError[],
): HighDensityRoute[] => {
  let routes = hdRoutes
  let errors = getErrors(routes)
  const tried = new Set<string>()
  // moves that added no errors but left the via too close to a trace, to try
  // with a bend
  const toBend: { via: { x: number; y: number }; x: number; y: number }[] = []

  const move = (from: { x: number; y: number }, x: number, y: number) =>
    routes.map((r) => ({
      ...r,
      vias: r.vias.map((v) => (near(v, from) ? { ...v, x, y } : v)),
      route: r.route.map((p) => (near(p, from) ? { ...p, x, y } : p)),
    }))

  /** Whether any part of the route is within LOCAL_REACH of the point. */
  const passesNear = (r: HighDensityRoute, at: { x: number; y: number }) =>
    r.route.some((b, i) => {
      const a = r.route[i - 1] ?? b
      const [dx, dy] = [b.x - a.x, b.y - a.y]
      const length2 = dx * dx + dy * dy
      const t = length2
        ? Math.max(
            0,
            Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / length2),
          )
        : 0
      return Math.hypot(a.x + t * dx - at.x, a.y + t * dy - at.y) < LOCAL_REACH
    })

  /**
   * Checking the whole board for every candidate is far too slow, so a
   * candidate is first checked on the routes near the change alone. The
   * returned function gives the errors of a candidate for that part of the
   * board, and how many it had before the change.
   */
  const localCheck = (
    base: HighDensityRoute[],
    at: { x: number; y: number },
  ) => {
    const picked = base.flatMap((r, i) => (passesNear(r, at) ? [i] : []))
    const pick = (all: HighDensityRoute[]) => picked.map((i) => all[i]!)
    const before = getErrors(pick(base))
    return {
      before,
      errorsOf: (candidate: HighDensityRoute[]) => getErrors(pick(candidate)),
    }
  }

  const otherThanTraces = (found: ClearanceError[]) =>
    found.filter((e) => !e.type?.includes("trace")).length

  const isRouteEnd = (via: { x: number; y: number }) =>
    routes.some((r) =>
      [r.route[0], r.route.at(-1)].some((p) => p && near(p, via)),
    )

  /** Takes the candidate if the whole board has fewer errors with it. */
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
        const kept = new Set<number>()
        const local = localCheck(routes, via)
        for (let step = 1; step <= MAX_STEPS; step++) {
          for (let i = 0; i < DIRECTIONS; i++) {
            const angle = (2 * Math.PI * i) / DIRECTIONS
            const x = via.x + step * STEP * Math.cos(angle)
            const y = via.y + step * STEP * Math.sin(angle)
            const candidate = move(via, x, y)
            const found = local.errorsOf(candidate)
            if (found.length < local.before.length && accept(candidate))
              return true
            if (found.length > local.before.length || kept.has(i)) continue
            const byTrace = found.some(
              (e) =>
                e.type?.includes("trace") &&
                e.center &&
                Math.hypot(e.center.x - x, e.center.y - y) < 0.05,
            )
            // and only if it clears something a bend could not
            if (!byTrace || otherThanTraces(found) >= otherThanTraces(local.before))
              continue
            kept.add(i)
            toBend.push({ via, x, y })
          }
        }
      }
    }
    return false
  }

  /** Bends a trace that runs past one of the errors away from it. */
  const bendAway = (
    base: HighDensityRoute[],
    center: { x: number; y: number },
    searched = base,
    reach?: number,
  ): boolean => {
    for (const spot of traceSpotsNear(searched, center, reach)) {
      const local = localCheck(base, spot)
      for (let step = 1; step <= BEND_STEPS; step++) {
        for (let i = 0; i < BEND_DIRECTIONS; i++) {
          const angle = (2 * Math.PI * i) / BEND_DIRECTIONS
          const x = spot.x + step * BEND_STEP * Math.cos(angle)
          const y = spot.y + step * BEND_STEP * Math.sin(angle)
          const candidate = bendTrace(base, spot, x, y)
          // fewer than the board's routes had, or than the moved via had
          const found = local.errorsOf(candidate)
          if (found.length < local.before.length && accept(candidate))
            return true
        }
      }
    }
    return false
  }

  const bendOne = (): boolean => {
    for (const { center, type } of errors) {
      if (!center || !type?.includes("trace")) continue
      const key = `bend ${center.x},${center.y}`
      if (tried.has(key)) continue
      tried.add(key)
      if (bendAway(routes, center)) return true
    }
    return false
  }

  /**
   * Moves a via to where the errors left are with traces, then bends those
   * away: for a via that neither step alone can free.
   */
  const moveThenBend = (): boolean => {
    while (toBend.length > 0) {
      const { via, x, y } = toBend.shift()!
      // only for a via that is still there and still beside an error
      const stillBad =
        routes.some((r) => r.vias.some((v) => near(v, via))) &&
        errors.some(
          (e) =>
            e.center &&
            Math.hypot(e.center.x - via.x, e.center.y - via.y) < SEARCH_RADIUS,
        )
      if (!stillBad) continue
      const moved = move(via, x, y)
      // the moved via's own traces are not the ones to bend
      const others = moved.map((r) =>
        r.vias.some((v) => near(v, { x, y })) ? { ...r, route: [] } : r,
      )
      for (const { center, type } of getErrors(moved)) {
        if (!center || !type?.includes("trace")) continue
        if (Math.hypot(center.x - x, center.y - y) >= 0.05) continue
        if (bendAway(moved, center, others, VIA_REACH)) return true
      }
    }
    return false
  }

  while (errors.length > 0 && (fixOne() || bendOne() || moveThenBend()));
  return routes
}
