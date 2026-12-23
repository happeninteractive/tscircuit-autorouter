import { expect, test } from "bun:test"
import { growUnconnectedObstacles } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/growUnconnectedObstacles"
import type { Obstacle, SimpleRouteJson } from "lib/types"

const rect = (connectedTo: string[]): Obstacle => ({
  type: "rect",
  layers: ["top"],
  center: { x: 0, y: 0 },
  width: 2,
  height: 1,
  connectedTo,
})

test("keep-outs and holes grow by what the router falls short of the clearance, copper does not", () => {
  const srj = {
    minTraceToPadEdgeClearance: 0.15,
    obstacles: [rect([]), rect(["pcb_smtpad_1"])],
  } as unknown as SimpleRouteJson
  const [keepout, pad] = growUnconnectedObstacles(srj).obstacles
  expect([keepout!.width, keepout!.height]).toEqual([2.2, 1.2])
  expect([pad!.width, pad!.height]).toEqual([2, 1])
  expect(srj.obstacles[0]!.width).toBe(2)
  expect(growUnconnectedObstacles({ ...srj, minTraceToPadEdgeClearance: undefined }).obstacles[0]!.width).toBe(2)
})
