import { SolverRuntime } from '@tscircuit/solver-utils/runtime/node';
import { ThreadedSolverRuntimeOptions } from '@tscircuit/solver-utils';

type AutorouterSolverRuntimeOptions = Omit<ThreadedSolverRuntimeOptions, "workerSource" | "workerUrl">;
/** The host owns this pool and reuses it across solves before disposing it. */
declare function createAutorouterSolverRuntime(options: AutorouterSolverRuntimeOptions): SolverRuntime;

export { type AutorouterSolverRuntimeOptions, createAutorouterSolverRuntime };
