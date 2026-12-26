import { SolverRuntime } from '@tscircuit/solver-utils/runtime/bun';
import { ThreadedSolverRuntimeOptions } from '@tscircuit/solver-utils';

type AutorouterSolverRuntimeOptions = Omit<ThreadedSolverRuntimeOptions, "workerSource" | "workerUrl">;
/** The host owns this pool and reuses it across solves before disposing it. */
declare function createAutorouterSolverRuntime(options: AutorouterSolverRuntimeOptions): SolverRuntime;

export { type AutorouterSolverRuntimeOptions, createAutorouterSolverRuntime };
