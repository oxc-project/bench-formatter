# Formatter Benchmark

How fast [oxfmt](https://oxc.rs/docs/guide/usage/formatter) formats real-world code, compared with [Prettier](https://prettier.io/),
as is and with [@prettier/plugin-oxc](https://github.com/prettier/prettier/tree/main/packages/plugin-oxc).
[bun fmt](https://bun.com/docs/format), [tidy](https://github.com/lukeed/tidy) and [Biome](https://biomejs.dev/) are listed for reference.

## Scenarios

The repositories are only a source of files, pinned to a commit in [`config.mjs`](./config.mjs):
their own formatter configs are left out, and every tool runs with ours.

| Scenario                                           | Files from                                            | What it shows                                              |
| -------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------- |
| A handful of staged files                          | [Outline](https://github.com/outline/outline)         | A pre-commit hook: startup dominates                       |
| One large file                                     | [TypeScript](https://github.com/microsoft/TypeScript) | Saving a big file in an editor: one thread, no parallelism |
| Web app                                            | [Outline](https://github.com/outline/outline)         | A typical app, TS/TSX with CSS-in-JS                       |
| Large monorepo                                     | [VS Code](https://github.com/microsoft/vscode)        | A big codebase                                             |
| SvelteKit site                                     | [svelte.dev](https://github.com/sveltejs/svelte.dev)  | Svelte, which oxfmt hands to Prettier for now              |
| Docs site with MDX and Astro                       | [Starlight](https://github.com/withastro/starlight)   | MDX and Astro, which oxfmt hands to Prettier for now       |
| Sorting imports, package.json and Tailwind classes | [Continue](https://github.com/continuedev/continue)   | oxfmt's built-in sorting vs Prettier with its plugins      |

Each corpus has the listed files, or the tracked files with a matching extension, up to 512 KiB,
minus the ones any compared tool fails to format ([`excludes/`](./excludes)).

## Method

- Every tool formats a fresh copy of the corpus in place: hyperfine restores it before each run
- After each run, `sync` and a pause as long as the run (up to 20 s), so a run's writes and heat do not slow down the next one
- On CI, each scenario runs on its own runner: compare tools within a scenario, not across them
- Each tool runs on its own, in an order that rotates between rounds
- [hyperfine](https://github.com/sharkdp/hyperfine) 2 records wall time, user time, peak RSS and instructions
- Each tool runs as its docs install it first: the npm package for Prettier, oxfmt and Biome
  (Node.js, then a native addon or binary; see the startup table), the native binary for bun fmt and tidy
- "Files oxfmt sent to Prettier" comes from oxfmt's own tracing (`OXC_LOG`)
- oxfmt releases are compared by instructions executed, which heat and clock speed do not move,
  so older releases get fewer runs and no pause.
  How much they still vary between runs (±) depends on how much JavaScript runs:
  about 0% on large corpora oxfmt formats in Rust, 1 to 2% on small ones (Node.js's startup),
  and up to 5% where oxfmt hands files to Prettier

## Notes

- Startup is a fixed cost per run.
  Where every file is formatted natively, "time minus startup" is the work itself
- Languages oxfmt hands to Prettier load it in each worker thread on first use, so their cost grows with parallelism, not file count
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

2026-12-03 · Neoverse-N2, 4 threads / Neoverse-V3, 4 threads · Linux 7.0.0-1020-azure · Node.js v26.14.0

Prettier 3.10.1 (plugin-oxc 0.2.4) · oxfmt 0.81.0 · bun 1.4.5 · tidy 2.1.2 · Biome 2.6.9

Times are medians of every run (each tool formats a fresh copy in place), ± their standard deviation. ⚠️: some runs exited with an error.

### oxfmt vs Prettier

Time:

| Scenario                                                      |  Files |      Prettier | Prettier + plugin-oxc |      oxfmt | oxfmt vs Prettier | Files oxfmt sent to Prettier |
| ------------------------------------------------------------- | -----: | ------------: | --------------------: | ---------: | ----------------: | ---------------------------: |
| A handful of staged files (Outline)                           |      5 |    430 ms ±1% |            367 ms ±4% |  43 ms ±3% |      10.0x faster |                            0 |
| One large file (TypeScript's parser.ts, 540 KB)               |      1 |  508 ms ±1.0% |          363 ms ±0.5% |  35 ms ±2% |      14.6x faster |                            0 |
| Web app (Outline)                                             |  2,686 |   25.24 s ±3% |         20.65 s ±0.2% | 401 ms ±4% |      62.9x faster |                            0 |
| Large monorepo (VS Code)                                      | 19,873 |  310.63 s ±1% |        260.79 s ±0.9% | 3.38 s ±2% |      92.0x faster |                            0 |
| SvelteKit site (svelte.dev)                                   |  1,712 |   16.89 s ±1% |         16.85 s ±0.9% | 3.49 s ±1% |       4.8x faster |                          759 |
| Docs site with MDX and Astro (Starlight)                      |    916 |   13.34 s ±2% |           13.16 s ±4% | 4.75 s ±5% |       2.8x faster |                          400 |
| Sorting imports, package.json and Tailwind classes (Continue) |  2,158 | 27.94 s ±0.6% |         24.13 s ±0.9% | 1.14 s ±5% |      24.6x faster |                          181 |

Peak memory (RSS):

| Scenario                                                      | Prettier | Prettier + plugin-oxc |  oxfmt |
| ------------------------------------------------------------- | -------: | --------------------: | -----: |
| A handful of staged files (Outline)                           |   139 MB |                131 MB |  95 MB |
| One large file (TypeScript's parser.ts, 540 KB)               |   237 MB |                184 MB | 100 MB |
| Web app (Outline)                                             |   506 MB |                316 MB | 135 MB |
| Large monorepo (VS Code)                                      |   719 MB |                525 MB | 178 MB |
| SvelteKit site (svelte.dev)                                   |   428 MB |                386 MB | 743 MB |
| Docs site with MDX and Astro (Starlight)                      |   431 MB |                393 MB | 844 MB |
| Sorting imports, package.json and Tailwind classes (Continue) |   624 MB |                544 MB | 440 MB |

### For reference: bun fmt, tidy and Biome

Time (oxfmt − startup: minus its time on a single, already formatted file, on the same runner):

| Scenario                                        |      oxfmt | oxfmt − startup |    bun fmt |        tidy |        Biome |
| ----------------------------------------------- | ---------: | --------------: | ---------: | ----------: | -----------: |
| A handful of staged files (Outline)             |  43 ms ±3% |          0.0 ms | 6.8 ms ±2% |  3.9 ms ±5% |    49 ms ±1% |
| One large file (TypeScript's parser.ts, 540 KB) |  35 ms ±2% |          8.2 ms |  10 ms ±8% | 22 ms ±1.0% |  61 ms ±1.0% |
| Web app (Outline)                               | 401 ms ±4% |          356 ms | 371 ms ±8% |  372 ms ±6% |   829 ms ±3% |
| Large monorepo (VS Code)                        | 3.38 s ±2% |          3.33 s | 3.26 s ±2% |  3.66 s ±1% | 9.30 s ±0.7% |

Startup:

| Tool                  | Runs as                                   |       Time | Peak memory (RSS) |
| --------------------- | ----------------------------------------- | ---------: | ----------------: |
| Prettier              | Node.js                                   | 101 ms ±1% |             69 MB |
| Prettier + plugin-oxc | Node.js, with a native addon (the parser) |  91 ms ±1% |             70 MB |
| oxfmt                 | Node.js, with a native addon              |  43 ms ±2% |             84 MB |
| bun fmt               | Native binary                             | 4.1 ms ±4% |             15 MB |
| tidy                  | Native binary                             | 1.9 ms ±5% |              4 MB |
| Biome                 | Node.js launcher, then the native binary  |  42 ms ±2% |             48 MB |

### oxfmt releases

Instructions executed (median ± σ, then the change from the release before):

| Scenario                                                      |        0.79.0 |                0.80.0 |                0.81.0 |
| ------------------------------------------------------------- | ------------: | --------------------: | --------------------: |
| A handful of staged files (Outline)                           |    0.16 G ±2% |    0.16 G ±1% (-1.3%) |    0.16 G ±2% (+3.5%) |
| One large file (TypeScript's parser.ts, 540 KB)               |  0.23 G ±0.8% |    0.23 G ±1% (-0.5%) |  0.23 G ±0.8% (+1.9%) |
| Web app (Outline)                                             |  3.18 G ±0.0% |  3.11 G ±0.0% (-2.2%) |  3.14 G ±0.1% (+1.0%) |
| Large monorepo (VS Code)                                      | 54.91 G ±0.0% | 53.83 G ±0.0% (-2.0%) | 53.98 G ±0.0% (+0.3%) |
| SvelteKit site (svelte.dev)                                   |   47.01 G ±1% | 46.77 G ±0.7% (-0.5%) | 46.67 G ±1.0% (-0.2%) |
| Docs site with MDX and Astro (Starlight)                      | 80.17 G ±0.8% |   79.84 G ±1% (-0.4%) | 80.32 G ±0.9% (+0.6%) |
| Sorting imports, package.json and Tailwind classes (Continue) |   13.12 G ±4% |   13.26 G ±3% (+1.1%) |   13.62 G ±2% (+2.7%) |

<!-- BENCHMARK_RESULTS_END -->

# [Sponsored By](https://oxc.rs/sponsor)

<p align="center">
  <a href="https://oxc.rs/sponsor">
    <img src="https://raw.githubusercontent.com/oxc-project/sponsors/main/sponsors.svg" alt="Our sponsors" />
  </a>
</p>
