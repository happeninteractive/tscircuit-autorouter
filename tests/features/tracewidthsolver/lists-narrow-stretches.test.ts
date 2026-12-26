import { expect, test } from "bun:test"
import { getNarrowStretches } from "lib/autorouter-pipelines/AutoroutingPipeline9_PreloadedTraceGraph/getNarrowStretches"

test("a segment is as narrow as its first point", () => {
  const wire = (x: number, width: number) => ({
    route_type: "wire" as const,
    layer: "top",
    x,
    y: 0,
    width,
  })
  const stretches = getNarrowStretches(
    [
      {
        type: "pcb_trace",
        pcb_trace_id: "a_0",
        connection_name: "a",
        route: [wire(0, 0.25), wire(1, 0.15), wire(3, 0.25), wire(4, 0.25)],
      },
    ],
    [{ name: "a", nominalTraceWidth: 0.25, pointsToConnect: [] }],
  )

  expect(stretches.map((s) => [s.start.x, s.end.x, s.width])).toEqual([
    [1, 3, 0.15],
  ])
})
