# Formatter Benchmark

How fast [Oxfmt](https://oxc.rs/docs/guide/usage/formatter) formats real-world code, compared with [Prettier](https://prettier.io/),
as is and with [@prettier/plugin-oxc](https://github.com/prettier/prettier/tree/main/packages/plugin-oxc).
[bun fmt](https://bun.com/docs/format), [tidy](https://github.com/lukeed/tidy) and [Biome](https://biomejs.dev/) are listed for reference.

## Scenarios

Listed with the [results](#results), from [`config.mjs`](./config.mjs).
The repositories are only a source of files, pinned to a commit:
their own formatter configs are left out, and every tool runs with ours.

Each corpus has the listed files, or the tracked files with a matching extension, up to 512 KiB,
minus the ones any compared tool fails to format ([`excludes/`](./excludes)).

## Method

- Every tool formats a fresh copy of the corpus in place: hyperfine restores it before each run
- A first run per tool warms up and sets how many runs fit in the time budget;
  where one run is already past it, that first run is the first round's
- After each run, `sync` and a pause as long as the run (up to 20 s), so a run's writes and heat do not slow down the next one
- On CI, each scenario runs on its own runner: compare tools within a scenario, not across them
- Each tool runs on its own, in an order that rotates between rounds
- [hyperfine](https://github.com/sharkdp/hyperfine) 2 records wall time, user time, peak RSS and instructions
- Each tool runs as its docs install it first: the npm package for Prettier, Oxfmt and Biome
  (Node.js, then a native addon or binary; see the startup table), the native binary for bun fmt and tidy
- "Sent to Prettier" comes from Oxfmt's own tracing (`OXC_LOG`)
- Oxfmt releases are compared by instructions executed, which heat and clock speed do not move,
  so older releases get fewer runs and no pause (see the note below their table)

## Notes

- Startup is a fixed cost per run.
  Where every file is formatted natively, "time minus startup" is the work itself
- Languages Oxfmt hands to Prettier load it in each worker thread on first use, so their cost grows with parallelism, not file count
- Every tool runs with our config only: passed by its flag, and the repos' own formatter configs are left out

## Run

Requires [hyperfine](https://github.com/sharkdp/hyperfine) 2 and `rsync`.

```bash
pnpm run bench          # setup + bench, prints the results
pnpm run update-readme  # also writes them below

node setup.mjs                         # tools, repos and corpora (into $BENCH_WORK_DIR, default: a temp dir)
node bench.mjs [scenario...]
node report.mjs [results.json...]      # merges the results of several runs (CI: one per scenario)
node setup.mjs --refresh-excludes      # after bumping a commit in config.mjs
```

## Results

<!-- BENCHMARK_RESULTS_START -->

Updated by CI.

<!-- BENCHMARK_RESULTS_END -->

# [Sponsored By](https://oxc.rs/sponsor)

<p align="center">
  <a href="https://oxc.rs/sponsor">
    <img src="https://raw.githubusercontent.com/oxc-project/sponsors/main/sponsors.svg" alt="Our sponsors" />
  </a>
</p>
