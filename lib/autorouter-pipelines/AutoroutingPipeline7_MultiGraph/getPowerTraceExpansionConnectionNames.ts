import type { SimpleRouteJson } from "lib/types"

const MINIMUM_POWER_WIDTH_INCREASE_MM = 0.1
const MINIMUM_POWER_WIDTH_RATIO = 2

/**
 * Select connections whose requested width is materially larger than the
 * board's ordinary routing width. This keeps signal and differential-pair
 * traces out of every mutating power-expansion pass by default. With
 * `everyWiderNet`, any width above the board's minimum is selected.
 */
export const getPowerTraceExpansionConnectionNames = (
  srj: SimpleRouteJson,
  everyWiderNet = false,
): string[] => {
  const minimumPowerWidth = everyWiderNet
    ? srj.minTraceWidth + 2e-6
    : Math.max(
        srj.minTraceWidth + MINIMUM_POWER_WIDTH_INCREASE_MM,
        srj.minTraceWidth * MINIMUM_POWER_WIDTH_RATIO,
      )
  return srj.connections.flatMap((connection) => {
    const nominalWidth =
      connection.nominalTraceWidth ?? srj.nominalTraceWidth ?? srj.minTraceWidth
    return nominalWidth + 1e-6 >= minimumPowerWidth ? [connection.name] : []
  })
}
