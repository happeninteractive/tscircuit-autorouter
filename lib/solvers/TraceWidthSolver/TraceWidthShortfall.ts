/** Why a stretch of a trace is narrower than the width its connection wants. */
export type TraceWidthShortfallReason =
  /** A pad, keep-out or other obstacle leaves no room. */
  | "obstacle"
  /** Another net's trace leaves no room. */
  | "trace"
  /** Another net's via leaves no room. */
  | "via"
  /** The trace is necked to fit the pad it ends on. */
  | "terminal_pad"
  /** There is room, but only for a moment between two narrower stretches. */
  | "between_narrow_stretches"

export interface TraceWidthShortfall {
  connectionName: string
  wantedWidth: number
  width: number
  z: number
  start: { x: number; y: number }
  end: { x: number; y: number }
  length: number
  reason: TraceWidthShortfallReason
  /** The obstacle or other net in the way. */
  blockedBy?: string
  /** The widest trace that keeps its clearance from what is in the way. */
  widthThatFits?: number
}
