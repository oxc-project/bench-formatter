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

2026-12-03 07:27 UTC · Neoverse-N2, 4 threads · Linux 7.0.0-1020-azure · Node.js v26.14.0

Prettier 3.10.1 (plugin-oxc 0.2.4) · Oxfmt 0.81.0 · bun 1.4.5 · tidy 2.1.2 · Biome 2.6.9

Times are medians of every run (each tool formats a fresh copy in place), ± their standard deviation. ⚠️: some runs exited with an error.

### Scenarios

| Scenario                                                             | Files from                                                                                                              | Files                                                                                                                                                              | Sent to Prettier | Notes                                                                                             |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------: | ------------------------------------------------------------------------------------------------- |
| Pre-commit hook: 5 staged files (Outline)                            | [outline/outline@307b385](https://github.com/outline/outline/tree/307b385a98d56e95657797227660cf2ec080a664)             | 5: md 1 · yml 1 · ts 1 · tsx 1 · json 1                                                                                                                            |                0 | Startup dominates                                                                                 |
| Saving in an editor: one large file (TypeScript's parser.ts, 540 KB) | [microsoft/TypeScript@1e4744d](https://github.com/microsoft/TypeScript/tree/1e4744d68260a7cb91b62b12edc3f6a2187faaf1)   | 1: ts 1                                                                                                                                                            |                0 | From stdin to stdout, as editor integrations that call a CLI do: one thread, no file walk         |
| React app (Outline)                                                  | [outline/outline@307b385](https://github.com/outline/outline/tree/307b385a98d56e95657797227660cf2ec080a664)             | 2,686: ts 1,688 · tsx 789 · js 67 · json 62 · md 30 · yml 24 · mjs 18 · html 5 · mts 2 · yaml 1                                                                    |                0 | TS/TSX with CSS-in-JS                                                                             |
| Vue app (Hoppscotch)                                                 | [hoppscotch/hoppscotch@f690151](https://github.com/hoppscotch/hoppscotch/tree/f690151d3f262c97305f87ddf141c6c39699b21e) | 2,065: ts 1,120 · vue 407 · graphql 229 · json 187 · js 39 · md 28 · yml 13 · scss 11 · mjs 10 · yaml 7 · html 5 · cjs 5 · mts 2 · css 2                           |                0 | `.vue` with TS and GraphQL                                                                        |
| Angular app (Bitwarden)                                              | [bitwarden/clients@995f53e](https://github.com/bitwarden/clients/tree/995f53e463da361b1921b653352b8912d295919c)         | 9,270: ts 7,572 · component.html 871 · json 380 · md 143 · js 111 · mjs 61 · yml 56 · scss 27 · html 22 · css 22 · tsx 2 · yaml 2 · mts 1                          |                0 | `.component.html` templates with TS, without the locale JSON (`messages.json`, half of the bytes) |
| Svelte site (svelte.dev)                                             | [sveltejs/svelte.dev@7fb7bc7](https://github.com/sveltejs/svelte.dev/tree/7fb7bc77f670eab419ca992eccc2b8d7b01138f6)     | 1,712: md 659 · svelte 557 · js 182 · ts 144 · json 135 · css 19 · html 8 · yml 7 · yaml 1                                                                         |              759 | Svelte, which Oxfmt hands to Prettier for now                                                     |
| Astro docs with MDX (Starlight)                                      | [withastro/starlight@088a13d](https://github.com/withastro/starlight/tree/088a13df05e6e34b893c1dc32edc7bf3ac18d397)     | 916: mdx 306 · ts 273 · astro 92 · json 84 · md 76 · html 31 · mjs 19 · yml 19 · css 13 · jsonc 2 · yaml 1                                                         |              400 | MDX and Astro, which Oxfmt hands to Prettier for now                                              |
| Large TypeScript monorepo (VS Code)                                  | [microsoft/vscode@1e465fd](https://github.com/microsoft/vscode/tree/1e465fd73617fe811d4f3e710107d4c77acd6404)           | 19,873: ts 16,297 · json 1,142 · yaml 677 · css 579 · md 440 · tsx 254 · yml 144 · html 107 · js 106 · mts 98 · mjs 13 · cjs 5 · scss 4 · jsonc 3 · less 3 · jsx 1 |                0 | A big codebase                                                                                    |
| Sorting imports, package.json and Tailwind classes (Continue)        | [continuedev/continue@5522c6f](https://github.com/continuedev/continue/tree/5522c6f44ca0ac3528b37244818fbfa39b5af470)   | 2,158: ts 1,426 · tsx 345 · md 126 · json 107 · js 63 · yml 36 · yaml 28 · css 10 · mjs 7 · html 6 · cjs 2 · jsx 2                                                 |              181 | Oxfmt's built-in sorting vs Prettier with its plugins                                             |

### Oxfmt and Prettier

Time:

| Scenario                                                             |       Prettier | Prettier + plugin-oxc |      Oxfmt | Oxfmt speedup |
| -------------------------------------------------------------------- | -------------: | --------------------: | ---------: | ------------: |
| Pre-commit hook: 5 staged files (Outline)                            |     448 ms ±4% |            382 ms ±1% |  45 ms ±3% |          9.9x |
| Saving in an editor: one large file (TypeScript's parser.ts, 540 KB) |     817 ms ±2% |            585 ms ±2% |  49 ms ±2% |         16.5x |
| React app (Outline)                                                  |    24.09 s ±5% |           19.60 s ±1% | 383 ms ±3% |         62.9x |
| Vue app (Hoppscotch)                                                 |    23.85 s ±6% |           20.23 s ±1% | 266 ms ±4% |         89.7x |
| Angular app (Bitwarden)                                              |  78.80 s ±0.2% |           68.14 s ±2% | 1.21 s ±3% |         65.3x |
| Svelte site (svelte.dev)                                             |  16.43 s ±0.4% |           16.58 s ±2% | 3.51 s ±2% |          4.7x |
| Astro docs with MDX (Starlight)                                      |    12.02 s ±1% |           11.43 s ±1% | 4.01 s ±2% |          3.0x |
| Large TypeScript monorepo (VS Code)                                  | 323.15 s ±0.5% |          267.93 s ±2% | 3.52 s ±2% |         91.8x |
| Sorting imports, package.json and Tailwind classes (Continue)        |    27.38 s ±9% |           22.40 s ±5% | 1.03 s ±5% |         26.6x |

Peak memory (RSS):

| Scenario                                                             | Prettier | Prettier + plugin-oxc |  Oxfmt |
| -------------------------------------------------------------------- | -------: | --------------------: | -----: |
| Pre-commit hook: 5 staged files (Outline)                            |   138 MB |                130 MB |  95 MB |
| Saving in an editor: one large file (TypeScript's parser.ts, 540 KB) |   233 MB |                182 MB |  81 MB |
| React app (Outline)                                                  |   465 MB |                305 MB | 134 MB |
| Vue app (Hoppscotch)                                                 |   448 MB |                349 MB | 131 MB |
| Angular app (Bitwarden)                                              |   505 MB |                370 MB | 143 MB |
| Svelte site (svelte.dev)                                             |   449 MB |                392 MB | 743 MB |
| Astro docs with MDX (Starlight)                                      |   469 MB |                385 MB | 853 MB |
| Large TypeScript monorepo (VS Code)                                  |   713 MB |                454 MB | 178 MB |
| Sorting imports, package.json and Tailwind classes (Continue)        |   589 MB |                568 MB | 441 MB |

### For reference: bun fmt, tidy and Biome

Time (Oxfmt − startup: minus its time on a single, already formatted file, on the same runner; ≈ 0: within ±):

| Scenario                                                             |      Oxfmt | Oxfmt − startup |    bun fmt |       tidy |      Biome |
| -------------------------------------------------------------------- | ---------: | --------------: | ---------: | ---------: | ---------: |
| Pre-commit hook: 5 staged files (Outline)                            |  45 ms ±3% |             ≈ 0 | 7.4 ms ±5% | 4.3 ms ±4% |  50 ms ±2% |
| Saving in an editor: one large file (TypeScript's parser.ts, 540 KB) |  49 ms ±2% |          8.9 ms |  13 ms ±3% |  29 ms ±1% |  88 ms ±2% |
| React app (Outline)                                                  | 383 ms ±3% |          339 ms | 357 ms ±3% | 346 ms ±3% | 802 ms ±3% |
| Large TypeScript monorepo (VS Code)                                  | 3.52 s ±2% |          3.48 s | 3.41 s ±5% | 3.88 s ±2% | 9.71 s ±2% |

Startup:

| Tool                  | Runs as                                   |       Time | Peak memory (RSS) |
| --------------------- | ----------------------------------------- | ---------: | ----------------: |
| Prettier              | Node.js                                   | 104 ms ±2% |             69 MB |
| Prettier + plugin-oxc | Node.js, with a native addon (the parser) |  95 ms ±1% |             70 MB |
| Oxfmt                 | Node.js, with a native addon              |  44 ms ±2% |             84 MB |
| bun fmt               | Native binary                             | 4.1 ms ±3% |             15 MB |
| tidy                  | Native binary                             | 2.0 ms ±2% |              4 MB |
| Biome                 | Node.js launcher, then the native binary  |  44 ms ±6% |             48 MB |

### Oxfmt releases

Instructions executed (median ± σ, then the change from the release before):

| Scenario                                                             |        0.79.0 |                0.80.0 |                0.81.0 |
| -------------------------------------------------------------------- | ------------: | --------------------: | --------------------: |
| Pre-commit hook: 5 staged files (Outline)                            |  0.16 G ±0.8% |  0.16 G ±0.8% (+0.1%) |    0.16 G ±2% (+3.0%) |
| Saving in an editor: one large file (TypeScript's parser.ts, 540 KB) |    0.23 G ±1% |    0.23 G ±1% (+0.1%) |  0.23 G ±0.9% (+1.3%) |
| React app (Outline)                                                  |  3.18 G ±0.1% |  3.11 G ±0.1% (-2.2%) |  3.14 G ±0.1% (+1.0%) |
| Vue app (Hoppscotch)                                                 |  2.65 G ±0.1% |  2.59 G ±0.1% (-2.1%) |  2.60 G ±0.1% (+0.2%) |
| Angular app (Bitwarden)                                              |   89.87 G ±1% | 89.70 G ±0.7% (-0.2%) | 8.92 G ±0.0% (-90.1%) |
| Svelte site (svelte.dev)                                             |   47.12 G ±1% |   47.00 G ±1% (-0.2%) | 46.57 G ±0.9% (-0.9%) |
| Astro docs with MDX (Starlight)                                      | 80.29 G ±0.8% | 80.08 G ±0.4% (-0.3%) |   80.32 G ±1% (+0.3%) |
| Large TypeScript monorepo (VS Code)                                  | 54.91 G ±0.0% | 53.82 G ±0.0% (-2.0%) | 53.98 G ±0.0% (+0.3%) |
| Sorting imports, package.json and Tailwind classes (Continue)        |   13.45 G ±5% |   13.59 G ±3% (+1.0%) |   13.62 G ±3% (+0.2%) |

± is the standard deviation between runs. Changes smaller than a few ± are noise: about 0% on large corpora Oxfmt formats in Rust, 1 to 2% on small ones (Node.js's startup), and up to 5% where Oxfmt hands files to Prettier.

<!-- BENCHMARK_RESULTS_END -->

# [Sponsored By](https://oxc.rs/sponsor)

<p align="center">
  <a href="https://oxc.rs/sponsor">
    <img src="https://raw.githubusercontent.com/oxc-project/sponsors/main/sponsors.svg" alt="Our sponsors" />
  </a>
</p>
