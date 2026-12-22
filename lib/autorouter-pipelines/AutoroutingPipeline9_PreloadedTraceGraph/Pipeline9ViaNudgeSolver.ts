import { BaseSolver } from "lib/solvers/BaseSolver"
import type { HighDensityRoute } from "lib/types/high-density-types"
import { nudgeViasForClearance } from "./nudgeViasForClearance"

/** Last pass over the routes: move any via that still breaks a clearance. */
export class Pipeline9ViaNudgeSolver extends BaseSolver {
  private output: HighDensityRoute[]

  constructor(
    private params: {
      hdRoutes: HighDensityRoute[]
      getErrors: Parameters<typeof nudgeViasForClearance>[1]
    },
  ) {
    super()
    this.output = params.hdRoutes
  }

  override getSolverName(): string {
    return "Pipeline9ViaNudgeSolver"
  }

  override _step(): void {
    this.output = nudgeViasForClearance(
      this.params.hdRoutes,
      this.params.getErrors,
    )
    this.solved = true
  }

  getOutput(): HighDensityRoute[] {
    return this.output
  }
}
