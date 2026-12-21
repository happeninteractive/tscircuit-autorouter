# @tscircuit/capacity-autorouter, built with the board's clearances

The built files of tscircuit's autorouter (release 0.0.1077) with two changes, so that the router keeps the clearances a board asks for:

- the autorouter fork, branch `board-clearances` (commit fb3a879): github.com/happeninteractive/tscircuit-autorouter
- the repair package it bundles, `high-density-repair03`, branch `board-clearances` (commit 872e3f4): github.com/happeninteractive/high-density-repair03

Only `package.json` and `dist/` are here. To rebuild, check out the two branches above, build the router's GitHub-hosted dependencies first
(`@tscircuit/hypergraph`, `@tscircuit/fixed-via-hypergraph-solver`), replace `node_modules/high-density-repair03` with the second branch, then run
`bun scripts/build-solver-workers.ts && bunx tsup --minify terser --external @tscircuit/core --external circuit-to-svg --format esm`.
