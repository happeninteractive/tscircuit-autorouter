import { expect, test } from "bun:test"
import { solveWidths } from "./solveWidths"

test("a trace with room for its wanted width reports nothing", () => {
  const solver = solveWidths({})

  expect(solver.widthShortfalls).toEqual([])
  expect(solver.hdRoutesWithWidths[0]!.traceThickness).toBe(0.4)
})
