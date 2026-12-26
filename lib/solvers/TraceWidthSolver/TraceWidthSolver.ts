import { BaseSolver } from "../BaseSolver"
import {
  distance,
  getUnitVectorFromPointAToB,
  pointToBoxDistance,
  segmentToBoxMinDistance,
  segmentToCircleMinDistance,
  segmentToSegmentMinDistance,
} from "@tscircuit/math-utils"
import { HighDensityRoute } from "lib/types/high-density-types"
import { Obstacle, SimpleRouteConnection, SimpleRouteJson } from "lib/types"
import { ConnectivityMap } from "circuit-json-to-connectivity-map"
import { ObstacleSpatialHashIndex } from "lib/data-structures/ObstacleTree"
import { HighDensityRouteSpatialIndex } from "lib/data-structures/HighDensityRouteSpatialIndex"
import { GraphicsObject } from "graphics-debug"
import { getJumpersGraphics } from "lib/utils/getJumperGraphics"
import { createObjectsWithZLayers } from "lib/utils/createObjectsWithZLayers"
import { isObstacleConnectedToRoute } from "lib/solvers/TraceWidthSolver/isObstacleConnectedToRoute"
import type { TraceWidthShortfall } from "lib/solvers/TraceWidthSolver/TraceWidthShortfall"

const WIDTH_SAMPLE_DISTANCE = 0.1
/** A wider stretch shorter than this, between two narrower ones, stays narrow. */
const MIN_WIDENED_LENGTH = 0.5
const MIN_TERMINAL_TAPER_DISTANCE = 0.75
const TERMINAL_TAPER_SEGMENT_COUNT = 8
const COORDINATE_EPSILON = 1e-9

interface Point2D {
  x: number
  y: number
}

interface Point3D extends Point2D {
  z: number
}

type RoutePoint = HighDensityRoute["route"][number]
type TerminalPadLimit = {
  width: number
  neckDistance: number
}
type Blocker = {
  reason: "obstacle" | "trace" | "via"
  blockedBy: string
  widthThatFits: number
}
type RoutePiece = {
  start: RoutePoint
  end: RoutePoint
  length: number
  width: number
  blocker?: Blocker
}
type TaperRoutePointEntry = {
  distanceFromStart: number
  originalPointIndex?: number
}

export interface TraceWidthSolverInput {
  hdRoutes: HighDensityRoute[]
  connection: SimpleRouteConnection[]
  obstacles?: Obstacle[]
  connMap?: ConnectivityMap
  colorMap?: Record<string, string>
  minTraceWidth: number
  obstacleMargin?: number
  minTraceToHoleEdgeClearance?: number
  layerCount: number
}

/**
 * TraceWidthSolver determines the optimal trace width for each route.
 * Each short stretch of a trace gets the widest of
 * [nominalTraceWidth, (nominalTraceWidth + minTraceWidth)/2, minTraceWidth]
 * that keeps its clearance, so a trace is narrow only where space is short,
 * such as between the pins of a chip.
 *
 * It only runs width adjustments for routes whose connection provides a
 * nominalTraceWidth; routes without one are passed through unchanged.
 * The schedule is built per-route from that connection's nominalTraceWidth.
 */
export class TraceWidthSolver extends BaseSolver {
  override getSolverName(): string {
    return "TraceWidthSolver"
  }

  hdRoutes: HighDensityRoute[]
  hdRoutesWithWidths: HighDensityRoute[] = []

  nominalTraceWidth: number
  minTraceWidth: number
  obstacleMargin: number
  minTraceToHoleEdgeClearance?: number
  TRACE_WIDTH_SCHEDULE: number[]
  connectionNominalTraceWidthMap: Map<string, number>

  /** Every stretch left narrower than its connection wants, and why. */
  widthShortfalls: TraceWidthShortfall[] = []

  unprocessedRoutes: HighDensityRoute[] = []
  processedRoutes: HighDensityRoute[] = []

  // The trace whose clearances are being measured
  currentTrace: HighDensityRoute | null = null
  currentTargetWidth: number = 0

  // What is closest to the stretch last measured
  nearestBlocker?: Blocker

  // For visualization - track colliding objects
  lastCollidingObstacles: Obstacle[] = []
  lastCollidingRoutes: HighDensityRoute[] = []

  obstacles: Obstacle[] = []
  obstacleSHI?: ObstacleSpatialHashIndex
  hdRouteSHI: HighDensityRouteSpatialIndex
  connMap?: ConnectivityMap
  colorMap?: Record<string, string>

  constructor(input: TraceWidthSolverInput) {
    super()
    this.MAX_ITERATIONS = 1e6

    this.hdRoutes = [...input.hdRoutes]
    this.minTraceWidth = input.minTraceWidth
    this.obstacleMargin = input.obstacleMargin ?? 0.15
    this.minTraceToHoleEdgeClearance = input.minTraceToHoleEdgeClearance
    this.nominalTraceWidth = 0
    this.TRACE_WIDTH_SCHEDULE = []

    this.unprocessedRoutes = [...this.hdRoutes]
    this.connMap = input.connMap
    this.colorMap = input.colorMap
    const inferredLayerCount = input.layerCount
    this.obstacles = createObjectsWithZLayers(
      input.obstacles ?? [],
      inferredLayerCount,
    )
    this.connectionNominalTraceWidthMap = new Map()

    for (const connection of input.connection) {
      if (connection.nominalTraceWidth === undefined) {
        continue
      }
      this.connectionNominalTraceWidthMap.set(
        connection.name,
        connection.nominalTraceWidth,
      )
    }

    if (this.obstacles.length > 0) {
      this.obstacleSHI = new ObstacleSpatialHashIndex(
        "flatbush",
        this.obstacles,
      )
    }

    this.hdRouteSHI = new HighDensityRouteSpatialIndex(this.hdRoutes)
  }

  private getNominalTraceWidthForRoute(
    route: HighDensityRoute,
  ): number | undefined {
    const byName = this.connectionNominalTraceWidthMap.get(route.connectionName)
    if (byName !== undefined) {
      return byName
    }
    if (route.rootConnectionName) {
      return this.connectionNominalTraceWidthMap.get(route.rootConnectionName)
    }
    return undefined
  }

  _step() {
    const nextTrace = this.unprocessedRoutes.shift()
    if (!nextTrace) {
      this.hdRoutesWithWidths = this.processedRoutes
      this.warnAboutShortfalls()
      this.solved = true
      return
    }

    const nominalTraceWidth = this.getNominalTraceWidthForRoute(nextTrace)
    if (nominalTraceWidth === undefined) {
      const traceWidth = nextTrace.traceThickness ?? this.minTraceWidth
      this.processedRoutes.push(
        this.createRouteWithWidth(nextTrace, traceWidth),
      )
      return
    }

    this.nominalTraceWidth = nominalTraceWidth
    this.TRACE_WIDTH_SCHEDULE = [
      nominalTraceWidth,
      (nominalTraceWidth + this.minTraceWidth) / 2,
    ]
    if (nextTrace.route.length < 2) {
      this.processedRoutes.push(
        this.createRouteWithWidth(nextTrace, this.minTraceWidth),
      )
      return
    }

    this.currentTrace = nextTrace
    this.currentTargetWidth = nominalTraceWidth
    this.lastCollidingObstacles = []
    this.lastCollidingRoutes = []
    const tapered = this.createRouteWithWidth(nextTrace, nominalTraceWidth)
    const widened = {
      ...tapered,
      route: this.narrowWhereSpaceIsShort(tapered.route),
    }
    // the narrowest the trace is anywhere: each point carries its own width
    widened.traceThickness = Math.min(
      ...widened.route.map((point) => point.traceThickness!),
    )
    this.processedRoutes.push(widened)
    this.hdRouteSHI.removeRoute(widened.connectionName)
    this.hdRouteSHI.addRoute(widened)
    this.currentTrace = null
  }

  private warnAboutShortfalls(): void {
    const byConnection = Map.groupBy(
      this.widthShortfalls,
      (shortfall) => shortfall.connectionName,
    )
    for (const [name, shortfalls] of byConnection) {
      const total = shortfalls.reduce((sum, s) => sum + s.length, 0)
      const stretches = [...shortfalls]
        .sort((a, b) => b.length - a.length)
        .slice(0, 3)
        .map(
          (s) =>
            `${s.length.toFixed(1)} mm at ${s.width} mm near (${s.start.x.toFixed(2)}, ${s.start.y.toFixed(2)}): ${s.reason}${s.blockedBy ? ` ${s.blockedBy}` : ""}`,
        )
      console.warn(
        `TraceWidthSolver: ${name} wants ${shortfalls[0]!.wantedWidth} mm and is narrower for ${total.toFixed(1)} mm before any later widening pass. ${stretches.join("; ")}`,
      )
    }
  }

  /** The widest scheduled width that keeps the clearance between two points. */
  private getWidthThatFits(
    start: RoutePoint,
    end: RoutePoint,
  ): { width: number; blocker?: Blocker } {
    const clearance = this.getClearanceForSegment(start, end)
    const fitting = this.TRACE_WIDTH_SCHEDULE.find(
      (width) => width / 2 + this.obstacleMargin <= clearance,
    )
    const width = fitting ?? this.minTraceWidth
    if (width >= this.currentTargetWidth) return { width }
    return { width, blocker: this.nearestBlocker }
  }

  /** Cuts the segment into short stretches, each with the width that fits it. */
  private getRoutePieces(start: RoutePoint, end: RoutePoint): RoutePiece[] {
    const length = distance(start, end)
    const isCopper =
      start.z === end.z &&
      !(start.insideJumperPad && end.insideJumperPad) &&
      start.toNextSegmentType !== "through_obstacle"
    const count = isCopper
      ? Math.max(1, Math.ceil(length / WIDTH_SAMPLE_DISTANCE))
      : 1
    const thicknessAt = (t: number): number =>
      start.traceThickness! +
      (end.traceThickness! - start.traceThickness!) * t
    const pointAt = (t: number): RoutePoint => {
      if (t === 0) return start
      if (t === 1) return end
      return {
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
        z: start.z,
        traceThickness: thicknessAt(t),
      }
    }
    return Array.from({ length: count }, (_, index) => {
      const pieceStart = pointAt(index / count)
      const pieceEnd = pointAt((index + 1) / count)
      return {
        start: pieceStart,
        end: pieceEnd,
        length: length / count,
        ...(isCopper
          ? this.getWidthThatFits(pieceStart, pieceEnd)
          : { width: this.nominalTraceWidth }),
      }
    })
  }

  /** Keeps a trace from swelling for a moment between two narrow stretches. */
  private narrowShortSwellings(pieces: RoutePiece[]): void {
    let runStart = 0
    for (let index = 1; index <= pieces.length; index++) {
      const width = pieces[runStart]!.width
      if (index < pieces.length && pieces[index]!.width === width) continue
      const before = pieces[runStart - 1]?.width
      const after = pieces[index]?.width
      const run = pieces.slice(runStart, index)
      const runLength = run.reduce((total, piece) => total + piece.length, 0)
      if (
        before !== undefined &&
        after !== undefined &&
        before < width &&
        after < width &&
        runLength < MIN_WIDENED_LENGTH
      ) {
        for (const piece of run) piece.width = Math.max(before, after)
      }
      runStart = index
    }
  }

  /** Lists the stretches narrower than wanted, joining neighbours with one cause. */
  private recordShortfalls(connectionName: string, pieces: RoutePiece[]): void {
    let last: TraceWidthShortfall | undefined
    for (const { start, end, length, width, blocker } of pieces) {
      // the thickness before narrowing is below the wanted width near an end pad
      const taper = Math.max(start.traceThickness!, end.traceThickness!)
      const actual = Math.min(width, taper)
      if (actual >= this.currentTargetWidth - COORDINATE_EPSILON) {
        last = undefined
        continue
      }
      const reason =
        taper < width
          ? "terminal_pad"
          : (blocker?.reason ?? "between_narrow_stretches")
      const blockedBy = reason === blocker?.reason ? blocker.blockedBy : undefined
      if (
        last?.reason === reason &&
        last.blockedBy === blockedBy &&
        last.z === start.z
      ) {
        last.end = { x: end.x, y: end.y }
        last.length += length
        last.width = Math.min(last.width, actual)
        if (blockedBy) {
          last.widthThatFits = Math.min(
            last.widthThatFits!,
            blocker!.widthThatFits,
          )
        }
        continue
      }
      last = {
        connectionName,
        wantedWidth: this.currentTargetWidth,
        width: actual,
        z: start.z,
        start: { x: start.x, y: start.y },
        end: { x: end.x, y: end.y },
        length,
        reason,
        blockedBy,
        widthThatFits: blockedBy ? blocker!.widthThatFits : undefined,
      }
      this.widthShortfalls.push(last)
    }
  }

  private narrowWhereSpaceIsShort(route: RoutePoint[]): RoutePoint[] {
    const pieces = route
      .slice(1)
      .flatMap((end, index) => this.getRoutePieces(route[index]!, end))
    this.narrowShortSwellings(pieces)
    this.recordShortfalls(this.currentTrace!.connectionName, pieces)

    const narrowed: RoutePoint[] = []
    const add = (point: RoutePoint, width: number): void => {
      narrowed.push({
        ...point,
        traceThickness: Math.min(point.traceThickness!, width),
      })
    }
    // Both ends of a wider stretch are stepped in from a narrower neighbour, so
    // the trace is within its clearance whichever end gives a segment its width.
    const stepInto = (piece: RoutePiece, from: "start" | "end"): void => {
      const near = piece[from]
      const far = piece[from === "start" ? "end" : "start"]
      const t = 0.5
      add(
        {
          x: near.x + (far.x - near.x) * t,
          y: near.y + (far.y - near.y) * t,
          z: near.z,
          traceThickness: (near.traceThickness! + far.traceThickness!) / 2,
        },
        piece.width,
      )
    }
    for (const [index, piece] of pieces.entries()) {
      const previous = pieces[index - 1]
      const widens = previous !== undefined && previous.width < piece.width
      const narrows = previous !== undefined && previous.width > piece.width
      const isVertex = route.includes(piece.start)
      if (narrows) stepInto(previous, "end")
      if (isVertex || widens || narrows) {
        add(
          piece.start,
          Math.min(piece.width, previous?.width ?? piece.width),
        )
      }
      if (widens) stepInto(piece, "start")
    }
    const last = pieces[pieces.length - 1]!
    add(last.end, last.width)
    return narrowed
  }

  /**
   * Checks if an obstacle is a jumper pad belonging to the current trace's jumpers.
   * This is needed because jumper pads may not have connectedTo set properly.
   */
  private isObstacleOwnJumperPad(obstacle: Obstacle): boolean {
    if (!this.currentTrace?.jumpers) return false

    const TOLERANCE = 0.01 // 0.01mm tolerance for position matching

    for (const jumper of this.currentTrace.jumpers) {
      // Check if obstacle center is near jumper start or end
      const distToStart = Math.sqrt(
        (obstacle.center.x - jumper.start.x) ** 2 +
          (obstacle.center.y - jumper.start.y) ** 2,
      )
      const distToEnd = Math.sqrt(
        (obstacle.center.x - jumper.end.x) ** 2 +
          (obstacle.center.y - jumper.end.y) ** 2,
      )

      // Jumper pads are typically small rectangles at the start/end of jumpers
      // Check if obstacle center is within half the pad width of the jumper endpoint
      const maxDist = Math.max(obstacle.width, obstacle.height) / 2 + TOLERANCE
      if (distToStart < maxDist || distToEnd < maxDist) {
        return true
      }
    }

    return false
  }

  private getObstacleName(obstacle: Obstacle): string {
    const name =
      obstacle.obstacleId ??
      obstacle.connectedTo[0] ??
      `${obstacle.width.toFixed(2)}x${obstacle.height.toFixed(2)} at (${obstacle.center.x.toFixed(2)}, ${obstacle.center.y.toFixed(2)})`
    if (obstacle.shape !== "circle" || obstacle.isNonPlatedHole) return name
    return `${name} (round, measured as its square)`
  }

  private getClearanceForSegment(start: Point3D, end: Point3D): number {
    if (!this.currentTrace) return Infinity
    const rootConnectionName =
      this.currentTrace.rootConnectionName ?? this.currentTrace.connectionName
    const requiredClearance = this.currentTargetWidth / 2 + this.obstacleMargin
    let minClearance = Infinity
    this.nearestBlocker = undefined
    const consider = (
      reason: Blocker["reason"],
      blockedBy: () => string,
      clearance: number,
    ): void => {
      if (clearance >= minClearance) return
      minClearance = clearance
      if (clearance >= requiredClearance) return
      const widthThatFits = Math.max(0, 2 * (clearance - this.obstacleMargin))
      this.nearestBlocker = { reason, blockedBy: blockedBy(), widthThatFits }
    }
    this.lastCollidingObstacles = []
    this.lastCollidingRoutes = []

    // Query the complete clearance envelope, using explicit bounds rather than
    // passing a radius to an API that expects full width and height.
    const searchClearance =
      this.currentTargetWidth / 2 +
      Math.max(this.obstacleMargin, this.minTraceToHoleEdgeClearance ?? 0)
    const nearbyObstacles = new Set(
      this.obstacleSHI?.search({
        minX: Math.min(start.x, end.x) - searchClearance,
        minY: Math.min(start.y, end.y) - searchClearance,
        maxX: Math.max(start.x, end.x) + searchClearance,
        maxY: Math.max(start.y, end.y) + searchClearance,
      }),
    )
    // ObstacleTree indexes unrotated extents. Include rotated pads explicitly
    // so their copper outside those extents is also considered.
    for (const obstacle of this.obstacles) {
      if (obstacle.ccwRotationDegrees) nearbyObstacles.add(obstacle)
    }
    for (const obstacle of nearbyObstacles) {
      if (!this.isObstacleOnPointLayer(obstacle, start)) continue
      if (isObstacleConnectedToRoute(obstacle, this.currentTrace, this.connMap))
        continue
      if (
        obstacle.obstacleId &&
        this.connMap?.areIdsConnected(rootConnectionName, obstacle.obstacleId)
      )
        continue
      if (this.isObstacleOwnJumperPad(obstacle)) continue
      const angle = (-(obstacle.ccwRotationDegrees ?? 0) * Math.PI) / 180
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const localStart = {
        x:
          (start.x - obstacle.center.x) * cos -
          (start.y - obstacle.center.y) * sin,
        y:
          (start.x - obstacle.center.x) * sin +
          (start.y - obstacle.center.y) * cos,
      }
      const localEnd = {
        x:
          (end.x - obstacle.center.x) * cos - (end.y - obstacle.center.y) * sin,
        y:
          (end.x - obstacle.center.x) * sin + (end.y - obstacle.center.y) * cos,
      }
      const physicalClearance =
        obstacle.isNonPlatedHole && obstacle.shape === "circle"
          ? segmentToCircleMinDistance(start, end, {
              ...obstacle.center,
              radius: obstacle.width / 2,
            })
          : segmentToBoxMinDistance(localStart, localEnd, {
              center: { x: 0, y: 0 },
              width: obstacle.width,
              height: obstacle.height,
            })
      const margin = obstacle.isNonPlatedHole
        ? (this.minTraceToHoleEdgeClearance ?? this.obstacleMargin)
        : this.obstacleMargin
      const clearance = physicalClearance - (margin - this.obstacleMargin)
      consider("obstacle", () => this.getObstacleName(obstacle), clearance)
      if (clearance < requiredClearance)
        this.lastCollidingObstacles.push(obstacle)
    }

    const nearbyRoutes = this.hdRouteSHI.getConflictingRoutesForSegment(
      start,
      end,
      requiredClearance,
    )
    for (const { conflictingRoute } of nearbyRoutes) {
      const route = conflictingRoute as HighDensityRoute
      const otherRoot = route.rootConnectionName ?? route.connectionName
      if (otherRoot === rootConnectionName) continue
      if (this.connMap?.areIdsConnected(rootConnectionName, otherRoot)) continue
      let clearance = Infinity
      for (let index = 0; index < route.route.length - 1; index++) {
        const a = route.route[index]!
        const b = route.route[index + 1]!
        if (a.z !== b.z || a.z !== start.z) continue
        if (a.insideJumperPad && b.insideJumperPad) continue
        if (a.toNextSegmentType === "through_obstacle") continue
        clearance = Math.min(
          clearance,
          segmentToSegmentMinDistance(start, end, a, b) -
            (a.traceThickness ?? route.traceThickness) / 2,
        )
      }
      // The spatial index returns owning routes for both traces and vias.
      // Measure each via's copper radius, not its owner's trace half-width.
      let viaClearance = Infinity
      for (const via of route.vias) {
        viaClearance = Math.min(
          viaClearance,
          segmentToCircleMinDistance(start, end, {
            ...via,
            radius: route.viaDiameter / 2,
          }),
        )
      }
      consider("trace", () => otherRoot, clearance)
      consider("via", () => otherRoot, viaClearance)
      if (Math.min(clearance, viaClearance) < requiredClearance) {
        this.lastCollidingRoutes.push(route)
      }
    }
    return minClearance
  }

  private isObstacleOnPointLayer(obstacle: Obstacle, point: Point3D): boolean {
    return !obstacle.__zLayers || obstacle.__zLayers.includes(point.z)
  }

  private getAdjacentNonCoincidentRoutePoint(
    route: HighDensityRoute,
    endpointIndex: number,
  ): RoutePoint | undefined {
    const endpoint = route.route[endpointIndex]
    if (!endpoint) return undefined

    const step = endpointIndex === 0 ? 1 : -1
    for (
      let index = endpointIndex + step;
      index >= 0 && index < route.route.length;
      index += step
    ) {
      const candidate = route.route[index]!
      if (distance(candidate, endpoint) > COORDINATE_EPSILON) {
        return candidate
      }
    }

    return undefined
  }

  private getObstacleWidthAlongVector(
    obstacle: Obstacle,
    vector: Point2D,
  ): number {
    const rotationRadians = ((obstacle.ccwRotationDegrees ?? 0) * Math.PI) / 180
    const cos = Math.cos(rotationRadians)
    const sin = Math.sin(rotationRadians)
    const widthAxis = { x: cos, y: sin }
    const heightAxis = { x: -sin, y: cos }

    return (
      Math.abs(vector.x * widthAxis.x + vector.y * widthAxis.y) *
        obstacle.width +
      Math.abs(vector.x * heightAxis.x + vector.y * heightAxis.y) *
        obstacle.height
    )
  }

  private getTerminalPadWidthLimit(
    route: HighDensityRoute,
    endpointIndex: number,
    traceWidth: number,
  ): TerminalPadLimit | undefined {
    const endpoint = route.route[endpointIndex]
    if (!endpoint) return undefined

    const adjacent = this.getAdjacentNonCoincidentRoutePoint(
      route,
      endpointIndex,
    )
    if (!adjacent) return undefined

    const tangent =
      endpointIndex === 0
        ? getUnitVectorFromPointAToB(endpoint, adjacent)
        : getUnitVectorFromPointAToB(adjacent, endpoint)

    if (distance(tangent, { x: 0, y: 0 }) <= COORDINATE_EPSILON) {
      return undefined
    }

    const normal = { x: -tangent.y, y: tangent.x }
    let narrowestLimit: TerminalPadLimit | undefined

    for (const obstacle of this.obstacles) {
      if (!this.isObstacleOnPointLayer(obstacle, endpoint)) continue
      // Only pads containing this terminal can limit its width. Reject distant
      // pads before scanning their potentially large connectivity lists.
      if (pointToBoxDistance(endpoint, obstacle) > COORDINATE_EPSILON) continue
      if (!isObstacleConnectedToRoute(obstacle, route, this.connMap)) continue

      const limit = this.getObstacleWidthAlongVector(obstacle, normal)
      if (limit <= COORDINATE_EPSILON) continue

      const neckDistance =
        this.getObstacleWidthAlongVector(obstacle, tangent) / 2
      if (
        !narrowestLimit ||
        limit < narrowestLimit.width ||
        (Math.abs(limit - narrowestLimit.width) <= COORDINATE_EPSILON &&
          neckDistance > narrowestLimit.neckDistance)
      ) {
        narrowestLimit = { width: limit, neckDistance }
      }
    }

    if (!narrowestLimit) return undefined
    // never narrower than the board's narrowest track: the end of a drawn track
    // is seen as a tiny obstacle
    narrowestLimit.width = Math.max(narrowestLimit.width, this.minTraceWidth)
    if (narrowestLimit.width >= traceWidth - COORDINATE_EPSILON) {
      return undefined
    }

    return narrowestLimit
  }

  private getRouteDistanceInfo(route: RoutePoint[]) {
    const distances: number[] = [0]
    let totalDistance = 0

    for (let index = 1; index < route.length; index++) {
      const previous = route[index - 1]!
      const current = route[index]!
      totalDistance += distance(current, previous)
      distances.push(totalDistance)
    }

    return { distances, totalDistance }
  }

  private interpolateRoutePointAtDistance(
    route: RoutePoint[],
    distances: number[],
    distanceFromStart: number,
  ): RoutePoint {
    for (let index = 1; index < route.length; index++) {
      const segmentStartDistance = distances[index - 1]!
      const segmentEndDistance = distances[index]!
      const segmentLength = segmentEndDistance - segmentStartDistance

      if (distanceFromStart > segmentEndDistance + COORDINATE_EPSILON) {
        continue
      }

      const start = route[index - 1]!
      const end = route[index]!
      if (segmentLength <= COORDINATE_EPSILON) {
        return { ...end }
      }

      const t = Math.max(
        0,
        Math.min(1, (distanceFromStart - segmentStartDistance) / segmentLength),
      )

      return {
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
        z: start.z,
      }
    }

    return { ...route[route.length - 1]! }
  }

  private getTaperWidthAtDistance({
    distanceFromStart,
    totalDistance,
    startLimit,
    endLimit,
    taperDistance,
    traceWidth,
  }: {
    distanceFromStart: number
    totalDistance: number
    startLimit?: TerminalPadLimit
    endLimit?: TerminalPadLimit
    taperDistance: number
    traceWidth: number
  }): number {
    let width = traceWidth

    if (startLimit !== undefined && distanceFromStart <= taperDistance) {
      const neckDistance = Math.min(startLimit.neckDistance, taperDistance)
      if (distanceFromStart <= neckDistance) {
        width = Math.min(width, startLimit.width)
      } else {
        const t =
          (distanceFromStart - neckDistance) /
          Math.max(taperDistance - neckDistance, COORDINATE_EPSILON)
        width = Math.min(
          width,
          startLimit.width + (traceWidth - startLimit.width) * t,
        )
      }
    }

    if (endLimit !== undefined) {
      const distanceFromEnd = totalDistance - distanceFromStart
      if (distanceFromEnd <= taperDistance) {
        const neckDistance = Math.min(endLimit.neckDistance, taperDistance)
        if (distanceFromEnd <= neckDistance) {
          width = Math.min(width, endLimit.width)
        } else {
          const t =
            (distanceFromEnd - neckDistance) /
            Math.max(taperDistance - neckDistance, COORDINATE_EPSILON)
          width = Math.min(
            width,
            endLimit.width + (traceWidth - endLimit.width) * t,
          )
        }
      }
    }

    return width
  }

  private createTerminalTaperedRoute(
    route: HighDensityRoute,
    traceWidth: number,
  ): RoutePoint[] {
    if (route.route.length < 2) {
      return route.route.map((point) => ({
        ...point,
        traceThickness: point.traceThickness ?? traceWidth,
      }))
    }

    const startLimit = this.getTerminalPadWidthLimit(route, 0, traceWidth)
    const endLimit = this.getTerminalPadWidthLimit(
      route,
      route.route.length - 1,
      traceWidth,
    )

    const { distances, totalDistance } = this.getRouteDistanceInfo(route.route)
    if (totalDistance <= COORDINATE_EPSILON) {
      const terminalLimit = Math.min(
        startLimit?.width ?? traceWidth,
        endLimit?.width ?? traceWidth,
      )
      return route.route.map((point) => ({
        ...point,
        traceThickness: terminalLimit,
      }))
    }

    const taperDistance = Math.min(
      Math.max(traceWidth * 2, MIN_TERMINAL_TAPER_DISTANCE),
      totalDistance / 2,
    )
    const routePointEntries: TaperRoutePointEntry[] = distances.map(
      (distanceFromStart, originalPointIndex) => ({
        distanceFromStart,
        originalPointIndex,
      }),
    )
    const insertionDistances: number[] = []

    if (startLimit !== undefined) {
      insertionDistances.push(startLimit.neckDistance)
      for (let step = 0; step <= TERMINAL_TAPER_SEGMENT_COUNT; step++) {
        insertionDistances.push(
          (taperDistance * step) / TERMINAL_TAPER_SEGMENT_COUNT,
        )
      }
    }

    if (endLimit !== undefined) {
      insertionDistances.push(totalDistance - endLimit.neckDistance)
      for (let step = 0; step <= TERMINAL_TAPER_SEGMENT_COUNT; step++) {
        insertionDistances.push(
          totalDistance -
            taperDistance +
            (taperDistance * step) / TERMINAL_TAPER_SEGMENT_COUNT,
        )
      }
    }

    for (const rawDistance of insertionDistances) {
      const distanceFromStart = Math.max(
        0,
        Math.min(totalDistance, rawDistance),
      )
      const hasExistingEntry = routePointEntries.some(
        (entry) =>
          Math.abs(entry.distanceFromStart - distanceFromStart) <=
          COORDINATE_EPSILON,
      )
      if (!hasExistingEntry) {
        routePointEntries.push({ distanceFromStart })
      }
    }

    routePointEntries.sort((a, b) => {
      const distanceDelta = a.distanceFromStart - b.distanceFromStart
      if (Math.abs(distanceDelta) > COORDINATE_EPSILON) {
        return distanceDelta
      }
      return (
        (a.originalPointIndex ?? Infinity) - (b.originalPointIndex ?? Infinity)
      )
    })

    return routePointEntries.map((entry) => {
      const { distanceFromStart } = entry
      const point =
        entry.originalPointIndex !== undefined
          ? { ...route.route[entry.originalPointIndex]! }
          : this.interpolateRoutePointAtDistance(
              route.route,
              distances,
              distanceFromStart,
            )

      point.traceThickness = this.getTaperWidthAtDistance({
        distanceFromStart,
        totalDistance,
        startLimit,
        endLimit,
        taperDistance,
        traceWidth,
      })

      return point
    })
  }

  private createRouteWithWidth(
    route: HighDensityRoute,
    traceWidth: number,
  ): HighDensityRoute {
    return {
      connectionName: route.connectionName,
      rootConnectionName: route.rootConnectionName,
      startPcbPortId: route.startPcbPortId,
      endPcbPortId: route.endPcbPortId,
      traceThickness: traceWidth,
      viaDiameter: route.viaDiameter,
      route: this.createTerminalTaperedRoute(route, traceWidth),
      vias: [...route.vias],
      jumpers: route.jumpers,
    }
  }

  visualize(): GraphicsObject {
    const scheduleStr = this.TRACE_WIDTH_SCHEDULE.map((w) => w.toFixed(2)).join(
      ", ",
    )

    const visualization: GraphicsObject & {
      lines: NonNullable<GraphicsObject["lines"]>
      points: NonNullable<GraphicsObject["points"]>
      circles: NonNullable<GraphicsObject["circles"]>
      rects: NonNullable<GraphicsObject["rects"]>
    } = {
      lines: [],
      points: [],
      circles: [],
      rects: [],
      coordinateSystem: "cartesian",
      title: `Trace Width Solver (schedule: [${scheduleStr}]mm, fallback: ${this.minTraceWidth.toFixed(2)}mm, margin: ${this.obstacleMargin.toFixed(2)}mm)`,
    }

    // Build set of colliding obstacle IDs for quick lookup
    const collidingObstacleIds = new Set(
      this.lastCollidingObstacles.map((o) => o.obstacleId),
    )
    const collidingRouteNames = new Set(
      this.lastCollidingRoutes.map((r) => r.connectionName),
    )

    // Draw all obstacles (faded, with colliding ones highlighted)
    for (const obstacle of this.obstacles) {
      const isColliding = collidingObstacleIds.has(obstacle.obstacleId)
      const isOnLayer0 = obstacle.__zLayers?.includes(0)
      const isOnLayer1 = obstacle.__zLayers?.includes(1)

      let fillColor: string
      if (isColliding) {
        fillColor = "rgba(255, 0, 0, 0.6)"
      } else if (isOnLayer0 && isOnLayer1) {
        fillColor = "rgba(128, 0, 128, 0.15)"
      } else if (isOnLayer0) {
        fillColor = "rgba(255, 0, 0, 0.15)"
      } else if (isOnLayer1) {
        fillColor = "rgba(0, 0, 255, 0.15)"
      } else {
        fillColor = "rgba(128, 128, 128, 0.15)"
      }

      visualization.rects.push({
        center: obstacle.center,
        width: obstacle.width,
        height: obstacle.height,
        fill: fillColor,
        stroke: isColliding ? "red" : undefined,
        label: isColliding
          ? `COLLIDING: ${obstacle.obstacleId ?? "obstacle"}`
          : `${obstacle.obstacleId ?? "obstacle"} (Z: ${obstacle.__zLayers?.join(", ")})`,
      })
    }

    // Draw processed routes with their determined widths
    for (const route of this.processedRoutes) {
      if (route.route.length === 0) continue

      const isNominalWidth = route.traceThickness === this.nominalTraceWidth
      const isMidWidth = route.traceThickness === this.TRACE_WIDTH_SCHEDULE[1]
      const strokeColor = isNominalWidth
        ? "green"
        : isMidWidth
          ? "yellow"
          : "orange"

      for (let i = 0; i < route.route.length - 1; i++) {
        const current = route.route[i]!
        const next = route.route[i + 1]!

        // Skip segments inside jumper pads (these are drawn by getJumpersGraphics)
        if (current.insideJumperPad && next.insideJumperPad) {
          continue
        }

        if (current.z === next.z) {
          visualization.lines.push({
            points: [
              { x: current.x, y: current.y },
              { x: next.x, y: next.y },
            ],
            strokeColor,
            strokeWidth: current.traceThickness ?? route.traceThickness,
            label: `${route.connectionName} (w=${(
              current.traceThickness ?? route.traceThickness
            ).toFixed(2)})`,
          })
        }
      }

      for (const via of route.vias) {
        visualization.circles.push({
          center: { x: via.x, y: via.y },
          radius: route.viaDiameter / 2,
          fill: "rgba(255, 0, 255, 0.5)",
          label: `${route.connectionName} via`,
        })
      }

      // Draw jumpers
      if (route.jumpers && route.jumpers.length > 0) {
        const jumperGraphics = getJumpersGraphics(route.jumpers, {
          color: strokeColor,
          label: route.connectionName,
        })
        visualization.rects.push(...(jumperGraphics.rects ?? []))
        visualization.lines.push(...(jumperGraphics.lines ?? []))
      }
    }

    // Draw unprocessed routes (faded, with colliding ones highlighted)
    for (const route of this.unprocessedRoutes) {
      if (route.route.length === 0) continue

      const isColliding = collidingRouteNames.has(route.connectionName)

      for (let i = 0; i < route.route.length - 1; i++) {
        const current = route.route[i]!
        const next = route.route[i + 1]!

        if (current.z === next.z) {
          visualization.lines.push({
            points: [
              { x: current.x, y: current.y },
              { x: next.x, y: next.y },
            ],
            strokeColor: isColliding
              ? "rgba(255, 0, 0, 0.8)"
              : "rgba(128, 128, 128, 0.3)",
            strokeWidth: route.traceThickness ?? this.minTraceWidth,
            label: isColliding
              ? `COLLIDING: ${route.connectionName}`
              : route.connectionName,
          })
        }
      }
    }

    return visualization
  }

  /** Returns the routes with determined widths. This is the primary output of the solver. */
  getHdRoutesWithWidths(): HighDensityRoute[] {
    return this.hdRoutesWithWidths
  }
}
