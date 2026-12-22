# Formatter Benchmark

How fast [Oxfmt](https://oxc.rs/docs/guide/usage/formatter) formats real-world code, compared with [Prettier](https://prettier.io/),
as is and with [@prettier/plugin-oxc](https://github.com/prettier/prettier/tree/main/packages/plugin-oxc).
For reference, where they format every file, two native formatters that aim to print what Prettier prints.
What sets their numbers apart:

- [bun fmt](https://bun.com/docs/format): prints JS/TS straight from the HIR of Bun's type checker (shared with `bun lint`), with no AST of its own.
  A JS config runs in a separate `bun` process
- [tidy](https://github.com/lukeed/tidy): never starts JS, so its configs are JSON or TOML only.
  Parses JS/TS with oxc's parser, and formats Markdown from the parser's events, with no tree

## Method

**Files**

- The repositories are only a source of files, pinned to a commit ([`config.mjs`](./config.mjs))
- Each corpus has the listed files, or the tracked files with a matching extension, up to 512 KiB,
  minus the ones any compared tool fails to format ([`excludes/`](./excludes)),
  and minus dot files and directories (e.g. `.github/`), which tidy skips

**Runs**

- Every tool formats a fresh copy of the corpus in place: hyperfine restores it before each run
- A first run per tool warms up and sets how many runs fit in the time budget;
  where one run is already past it, that first run is the first round's
- Each tool runs on its own, in an order that rotates between rounds
- After each run, `sync` and a pause as long as the run (up to 20 s), so a run's writes and heat do not slow down the next one
- On CI, each scenario runs on its own runner: compare tools within a scenario, not across them

**Tools**

- Each tool runs as its docs install it first: the npm package for Prettier and Oxfmt
  (Node.js, then a native addon for Oxfmt), the native binary for bun fmt and tidy.
  The startup table shows what that costs on every run
- Every tool runs with our config, passed by its flag, so no nested config applies:
  the repos' own formatter configs are left out of the corpora, and with the flag Prettier and bun fmt also skip the `prettier` key of `package.json`
- Outputs are not compared: every tool aims for Prettier's output, but none prints exactly what Prettier prints

**Numbers**

- [hyperfine](https://github.com/sharkdp/hyperfine) 2 records wall time, user time, peak RSS and instructions
- "Oxfmt − startup": where every file is formatted natively, the work itself, startup being a fixed cost per run
- "Oxfmt sent to Prettier": the files Oxfmt does not format natively yet (in whole or in part), from its own tracing (`OXC_LOG`).
  Oxfmt loads Prettier in each worker thread on first use, so their cost grows with threads, not with files
- Oxfmt releases are compared by instructions executed, which heat and clock speed do not move,
  so older releases get fewer runs and no pause (see the note below their table)

## Results

<!-- BENCHMARK_RESULTS_START -->

- **Run**: 2026-12-22 06:04 UTC, 2 rounds
- **Machine**: Neoverse-N2, 4 threads (pre-commit, large-file, react, vue, svelte, astro, markdown, monorepo) / Neoverse-V3, 4 threads (angular, sorting) · Linux 7.0.0-1020-azure · Node.js v26.15.1
- **Versions**: Oxfmt 0.84.0 · Prettier 3.10.2 · @prettier/plugin-oxc 0.2.4 · bun fmt 1.5.0 · tidy 2.2.3
- **Times**: medians of every run, ± their standard deviation. ⚠️: some runs exited with an error

### Scenarios

| Scenario   | What                                                                                                                                                                                                                                                                                     | Files                                                                                                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pre-commit | Pre-commit hook: 5 staged files. Startup dominates<br>[outline/outline@307b385](https://github.com/outline/outline/tree/307b385a98d56e95657797227660cf2ec080a664)                                                                                                                        | 5 (190 KB): md 1 · yml 1 · ts 1 · tsx 1 · json 1                                                                                                                             |
| large-file | Saving in an editor: one large file (TypeScript's parser.ts, 540 KB). From stdin to stdout, as editor integrations that call a CLI do: one thread, no file walk<br>[microsoft/TypeScript@1e4744d](https://github.com/microsoft/TypeScript/tree/1e4744d68260a7cb91b62b12edc3f6a2187faaf1) | 1 (527 KB): ts 1                                                                                                                                                             |
| react      | React app. TS/TSX with CSS-in-JS<br>[outline/outline@307b385](https://github.com/outline/outline/tree/307b385a98d56e95657797227660cf2ec080a664)                                                                                                                                          | 2,634 (16.5 MB): ts 1,688 · tsx 789 · js 67 · json 57 · md 23 · html 5 · yml 2 · mts 2 · mjs 1                                                                               |
| vue        | Vue app. `.vue` with TS and GraphQL<br>[hoppscotch/hoppscotch@f690151](https://github.com/hoppscotch/hoppscotch/tree/f690151d3f262c97305f87ddf141c6c39699b21e)                                                                                                                           | 2,052 (13.0 MB): ts 1,120 · vue 407 · graphql 229 · json 185 · js 39 · md 27 · scss 11 · mjs 10 · yaml 5 · yml 5 · html 5 · cjs 5 · mts 2 · css 2                            |
| angular    | Angular app. `.component.html` templates with TS, without the locale JSON (`messages.json`, half of the bytes)<br>[bitwarden/clients@995f53e](https://github.com/bitwarden/clients/tree/995f53e463da361b1921b653352b8912d295919c)                                                        | 9,167 (42.1 MB): ts 7,569 · component.html 871 · json 361 · md 118 · js 110 · mjs 60 · scss 27 · css 22 · html 21 · yml 4 · yaml 2 · mts 1 · tsx 1                           |
| svelte     | Svelte app. `.svelte` with TS<br>[appwrite/console@843f17e](https://github.com/appwrite/console/tree/843f17e6e0ebe1f6c6ef01efa1ec96ae9bb2f85c)                                                                                                                                           | 1,459 (5.5 MB): svelte 1,015 · ts 421 · json 9 · md 5 · css 4 · js 3 · yml 1 · html 1                                                                                        |
| astro      | Astro docs site. `.astro`, MDX and some Markdown, without the API reference data (JSON, half of the bytes). Oxfmt hands MDX to Prettier for now<br>[microsoft/aspire.dev@e6083b2](https://github.com/microsoft/aspire.dev/tree/e6083b2d36395fc208bf4cc7499ff10053dda0f3)                 | 2,045 (20.9 MB): mdx 1,348 · ts 369 · astro 166 · md 78 · mjs 34 · json 29 · css 13 · js 4 · yml 2 · jsonc 1 · html 1                                                        |
| markdown   | Markdown docs. MDN's pages, with code blocks<br>[mdn/content@278a25c](https://github.com/mdn/content/tree/278a25ce377afe73bfce1d83bfa03e48aacd3536)                                                                                                                                      | 14,902 (60.4 MB): md 14,842 · yaml 27 · js 18 · json 13 · mjs 2                                                                                                              |
| monorepo   | Large TypeScript monorepo. A big codebase<br>[microsoft/vscode@1e465fd](https://github.com/microsoft/vscode/tree/1e465fd73617fe811d4f3e710107d4c77acd6404)                                                                                                                               | 19,425 (242.5 MB): ts 16,143 · json 1,060 · yaml 677 · css 580 · md 283 · tsx 254 · html 107 · js 103 · yml 103 · mts 91 · mjs 8 · cjs 5 · scss 4 · jsonc 3 · less 3 · jsx 1 |
| sorting    | Sorting imports, package.json and Tailwind classes. Oxfmt's built-in sorting vs Prettier with its plugins<br>[continuedev/continue@5522c6f](https://github.com/continuedev/continue/tree/5522c6f44ca0ac3528b37244818fbfa39b5af470)                                                       | 2,056 (11.6 MB): ts 1,426 · tsx 345 · json 92 · md 85 · js 63 · yaml 16 · css 10 · mjs 7 · html 6 · cjs 2 · yml 2 · jsx 2                                                    |

### Oxfmt and Prettier

Time, then peak memory (RSS):

| Scenario   |                 Prettier |   Prettier + plugin-oxc |                    Oxfmt | Oxfmt speedup | Oxfmt sent to Prettier |
| ---------- | -----------------------: | ----------------------: | -----------------------: | ------------: | ---------------------: |
| pre-commit |   426 ms ±0.8%<br>128 MB |  363 ms ±0.8%<br>129 MB |       46 ms ±2%<br>96 MB |          9.4x |                      0 |
| large-file |     862 ms ±3%<br>236 MB |    615 ms ±3%<br>182 MB |       50 ms ±2%<br>84 MB |         17.2x |                      0 |
| react      |    23.53 s ±5%<br>515 MB |   19.41 s ±4%<br>326 MB |     286 ms ±4%<br>135 MB |         82.4x |                      0 |
| vue        |   24.30 s ±10%<br>485 MB |   20.41 s ±2%<br>317 MB |     260 ms ±4%<br>130 MB |         93.5x |                      0 |
| angular    |    47.92 s ±4%<br>635 MB |   39.77 s ±4%<br>366 MB |    490 ms ±48%<br>144 MB |         97.8x |                      0 |
| svelte     |    18.19 s ±1%<br>436 MB | 18.36 s ±0.1%<br>430 MB |     204 ms ±3%<br>117 MB |         89.0x |                      0 |
| astro      |  46.00 s ±0.8%<br>461 MB |   43.31 s ±2%<br>408 MB | 13.28 s ±0.8%<br>1116 MB |          3.5x |   1,348 of 2,045 files |
| markdown   | 155.38 s ±0.8%<br>455 MB |  161.46 s ±1%<br>444 MB |     657 ms ±2%<br>135 MB |        236.3x |                      0 |
| monorepo   |   320.30 s ±3%<br>685 MB |  261.53 s ±1%<br>452 MB |     3.28 s ±3%<br>183 MB |         97.5x |                      0 |
| sorting    |    16.12 s ±1%<br>589 MB |   13.28 s ±2%<br>521 MB |     593 ms ±8%<br>419 MB |         27.2x |     179 of 2,056 files |

### For reference: bun fmt and tidy

Time (Oxfmt − startup: minus its time on a single, already formatted file, on the same runner; ≈ 0: within ±):

| Scenario   |      Oxfmt | Oxfmt − startup |     bun fmt |       tidy |
| ---------- | ---------: | --------------: | ----------: | ---------: |
| pre-commit |  46 ms ±2% |          1.0 ms | 5.9 ms ±12% | 4.4 ms ±5% |
| large-file |  50 ms ±2% |          8.9 ms |   13 ms ±2% |  29 ms ±1% |
| react      | 286 ms ±4% |          242 ms | 264 ms ±12% | 254 ms ±2% |
| vue        | 260 ms ±4% |          217 ms |  259 ms ±2% | 236 ms ±3% |
| svelte     | 204 ms ±3% |          164 ms | 244 ms ±12% | 195 ms ±5% |
| markdown   | 657 ms ±2% |          616 ms | 755 ms ±10% | 734 ms ±2% |
| monorepo   | 3.28 s ±3% |          3.24 s |  3.48 s ±3% | 3.79 s ±2% |

Startup:

| Tool                  | Runs as                                   |        Time | Peak memory (RSS) |
| --------------------- | ----------------------------------------- | ----------: | ----------------: |
| Prettier              | Node.js                                   | 106 ms ±13% |             69 MB |
| Prettier + plugin-oxc | Node.js, with a native addon (the parser) | 96 ms ±0.9% |             70 MB |
| Oxfmt                 | Node.js, with a native addon              |   45 ms ±2% |             85 MB |
| bun fmt               | Native binary                             |  2.6 ms ±3% |              8 MB |
| tidy                  | Native binary                             |  2.1 ms ±3% |              5 MB |

### Oxfmt releases

Instructions executed (median ± σ, then the change from the release before):

| Scenario   |         0.82.0 |                  0.83.0 |                 0.84.0 |
| ---------- | -------------: | ----------------------: | ---------------------: |
| pre-commit |   0.16 G ±0.9% |      0.16 G ±2% (-0.7%) |     0.16 G ±2% (+1.1%) |
| large-file |   0.23 G ±0.6% |      0.23 G ±1% (+1.1%) |     0.22 G ±1% (-3.8%) |
| react      |   3.03 G ±0.2% |    3.02 G ±0.1% (-0.4%) |   2.77 G ±0.1% (-8.3%) |
| vue        |   2.51 G ±0.2% |    2.51 G ±0.1% (-0.1%) |   2.32 G ±0.1% (-7.7%) |
| angular    |   8.55 G ±0.0% |    8.55 G ±0.0% (-0.1%) |   7.78 G ±0.0% (-9.0%) |
| svelte     | 102.10 G ±0.8% |  101.86 G ±1.0% (-0.2%) |  1.22 G ±0.3% (-98.8%) |
| astro      | 324.60 G ±0.8% | 288.29 G ±0.5% (-11.2%) | 286.28 G ±0.4% (-0.7%) |
| markdown   |  10.57 G ±0.0% |   9.49 G ±0.1% (-10.2%) |   9.19 G ±0.1% (-3.2%) |
| monorepo   |  51.39 G ±0.0% |   51.19 G ±0.0% (-0.4%) | 46.05 G ±0.0% (-10.0%) |
| sorting    |  12.18 G ±0.3% |   12.14 G ±0.7% (-0.4%) |  12.07 G ±0.6% (-0.6%) |

Changes smaller than a few ± are noise: about 0% on large corpora Oxfmt formats in Rust, 1 to 2% on small ones (Node.js's startup), and up to 5% where Oxfmt hands files to Prettier.

<!-- BENCHMARK_RESULTS_END -->

## Run

Requires [hyperfine](https://github.com/sharkdp/hyperfine) 2 and `rsync`.

```bash
pnpm run bench          # setup + bench, prints the results
pnpm run update-readme  # also writes them above

node setup.mjs                         # tools, repos and corpora (into $BENCH_WORK_DIR, default: a temp dir)
node bench.mjs [scenario...]
node report.mjs [results.json...]      # merges the results of several runs (CI: one per scenario)
node setup.mjs --refresh-excludes      # after bumping a commit in config.mjs
```

# [Sponsored By](https://oxc.rs/sponsor)

<p align="center">
  <a href="https://oxc.rs/sponsor">
    <img src="https://raw.githubusercontent.com/oxc-project/sponsors/main/sponsors.svg" alt="Our sponsors" />
  </a>
</p>
