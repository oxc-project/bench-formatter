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
  minus the ones any compared tool fails to format ([`excludes/`](./excludes))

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

- **Run**: 2026-12-17 06:28 UTC, 2 rounds
- **Machine**: Neoverse-N2, 4 threads (pre-commit, large-file, react, vue, angular, svelte, astro, monorepo) / Neoverse-V3, 4 threads (sorting) · Linux 7.0.0-1020-azure · Node.js v26.15.0
- **Versions**: Oxfmt 0.83.0 · Prettier 3.10.2 · @prettier/plugin-oxc 0.2.4 · bun fmt 1.4.5 · tidy 2.1.2
- **Times**: medians of every run, ± their standard deviation. ⚠️: some runs exited with an error

### Scenarios

| Scenario   | What                                                                                                                                                                                                                                                                                     | Files                                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| pre-commit | Pre-commit hook: 5 staged files. Startup dominates<br>[outline/outline@307b385](https://github.com/outline/outline/tree/307b385a98d56e95657797227660cf2ec080a664)                                                                                                                        | 5: md 1 · yml 1 · ts 1 · tsx 1 · json 1                                                                                                                            |
| large-file | Saving in an editor: one large file (TypeScript's parser.ts, 540 KB). From stdin to stdout, as editor integrations that call a CLI do: one thread, no file walk<br>[microsoft/TypeScript@1e4744d](https://github.com/microsoft/TypeScript/tree/1e4744d68260a7cb91b62b12edc3f6a2187faaf1) | 1: ts 1                                                                                                                                                            |
| react      | React app. TS/TSX with CSS-in-JS<br>[outline/outline@307b385](https://github.com/outline/outline/tree/307b385a98d56e95657797227660cf2ec080a664)                                                                                                                                          | 2,686: ts 1,688 · tsx 789 · js 67 · json 62 · md 30 · yml 24 · mjs 18 · html 5 · mts 2 · yaml 1                                                                    |
| vue        | Vue app. `.vue` with TS and GraphQL<br>[hoppscotch/hoppscotch@f690151](https://github.com/hoppscotch/hoppscotch/tree/f690151d3f262c97305f87ddf141c6c39699b21e)                                                                                                                           | 2,065: ts 1,120 · vue 407 · graphql 229 · json 187 · js 39 · md 28 · yml 13 · scss 11 · mjs 10 · yaml 7 · html 5 · cjs 5 · mts 2 · css 2                           |
| angular    | Angular app. `.component.html` templates with TS, without the locale JSON (`messages.json`, half of the bytes)<br>[bitwarden/clients@995f53e](https://github.com/bitwarden/clients/tree/995f53e463da361b1921b653352b8912d295919c)                                                        | 9,270: ts 7,572 · component.html 871 · json 380 · md 143 · js 111 · mjs 61 · yml 56 · scss 27 · html 22 · css 22 · tsx 2 · yaml 2 · mts 1                          |
| svelte     | Svelte site. Svelte, which Oxfmt hands to Prettier for now<br>[sveltejs/svelte.dev@7fb7bc7](https://github.com/sveltejs/svelte.dev/tree/7fb7bc77f670eab419ca992eccc2b8d7b01138f6)                                                                                                        | 1,712: md 659 · svelte 557 · js 182 · ts 144 · json 135 · css 19 · html 8 · yml 7 · yaml 1                                                                         |
| astro      | Astro docs with MDX. MDX and Astro, which Oxfmt hands to Prettier for now<br>[withastro/starlight@088a13d](https://github.com/withastro/starlight/tree/088a13df05e6e34b893c1dc32edc7bf3ac18d397)                                                                                         | 916: mdx 306 · ts 273 · astro 92 · json 84 · md 76 · html 31 · mjs 19 · yml 19 · css 13 · jsonc 2 · yaml 1                                                         |
| monorepo   | Large TypeScript monorepo. A big codebase<br>[microsoft/vscode@1e465fd](https://github.com/microsoft/vscode/tree/1e465fd73617fe811d4f3e710107d4c77acd6404)                                                                                                                               | 19,878: ts 16,297 · json 1,142 · yaml 677 · css 580 · md 441 · tsx 254 · yml 144 · js 109 · html 107 · mts 98 · mjs 13 · cjs 5 · scss 4 · jsonc 3 · less 3 · jsx 1 |
| sorting    | Sorting imports, package.json and Tailwind classes. Oxfmt's built-in sorting vs Prettier with its plugins<br>[continuedev/continue@5522c6f](https://github.com/continuedev/continue/tree/5522c6f44ca0ac3528b37244818fbfa39b5af470)                                                       | 2,158: ts 1,426 · tsx 345 · md 126 · json 107 · js 63 · yml 36 · yaml 28 · css 10 · mjs 7 · html 6 · cjs 2 · jsx 2                                                 |

### Oxfmt and Prettier

Time, then peak memory (RSS):

| Scenario   |                 Prettier |    Prettier + plugin-oxc |                Oxfmt | Oxfmt speedup | Oxfmt sent to Prettier |
| ---------- | -----------------------: | -----------------------: | -------------------: | ------------: | ---------------------: |
| pre-commit |     436 ms ±1%<br>139 MB |     371 ms ±2%<br>131 MB |   44 ms ±2%<br>96 MB |          9.8x |                      0 |
| large-file |     854 ms ±2%<br>237 MB |     606 ms ±1%<br>182 MB |   51 ms ±1%<br>84 MB |         16.7x |                      0 |
| react      |    22.87 s ±5%<br>550 MB |  18.39 s ±0.9%<br>315 MB | 357 ms ±2%<br>136 MB |         64.1x |                      0 |
| vue        |  25.41 s ±0.6%<br>429 MB |    22.10 s ±2%<br>352 MB | 374 ms ±3%<br>130 MB |         67.9x |                      0 |
| angular    |    78.42 s ±3%<br>535 MB |    67.14 s ±1%<br>349 MB | 929 ms ±4%<br>146 MB |         84.4x |                      0 |
| svelte     |    15.24 s ±1%<br>419 MB |  15.08 s ±0.6%<br>378 MB | 3.17 s ±2%<br>737 MB |          4.8x |     759 of 1,712 files |
| astro      |    12.11 s ±1%<br>440 MB |  11.69 s ±0.9%<br>386 MB | 3.79 s ±1%<br>865 MB |          3.2x |       307 of 916 files |
| monorepo   | 324.08 s ±0.4%<br>755 MB | 261.24 s ±0.5%<br>475 MB | 3.35 s ±1%<br>176 MB |         96.6x |                      0 |
| sorting    |  15.22 s ±0.3%<br>629 MB |    12.96 s ±1%<br>555 MB | 599 ms ±4%<br>429 MB |         25.4x |     181 of 2,158 files |

### For reference: bun fmt and tidy

Time (Oxfmt − startup: minus its time on a single, already formatted file, on the same runner; ≈ 0: within ±):

| Scenario   |      Oxfmt | Oxfmt − startup |    bun fmt |       tidy |
| ---------- | ---------: | --------------: | ---------: | ---------: |
| pre-commit |  44 ms ±2% |          1.6 ms | 6.9 ms ±2% | 4.1 ms ±5% |
| large-file |  51 ms ±1% |          8.2 ms |  13 ms ±2% |  29 ms ±1% |
| react      | 357 ms ±2% |          315 ms | 329 ms ±3% | 323 ms ±2% |
| monorepo   | 3.35 s ±1% |          3.31 s | 3.39 s ±2% | 3.84 s ±1% |

Startup:

| Tool                  | Runs as                                   |       Time | Peak memory (RSS) |
| --------------------- | ----------------------------------------- | ---------: | ----------------: |
| Prettier              | Node.js                                   | 100 ms ±2% |             69 MB |
| Prettier + plugin-oxc | Node.js, with a native addon (the parser) |  91 ms ±1% |             70 MB |
| Oxfmt                 | Node.js, with a native addon              |  43 ms ±3% |             85 MB |
| bun fmt               | Native binary                             | 4.0 ms ±5% |             15 MB |
| tidy                  | Native binary                             | 1.9 ms ±3% |              4 MB |

### Oxfmt releases

Instructions executed (median ± σ, then the change from the release before):

| Scenario   |        0.81.0 |                0.82.0 |                0.83.0 |
| ---------- | ------------: | --------------------: | --------------------: |
| pre-commit |    0.16 G ±2% |    0.16 G ±2% (-1.5%) |    0.16 G ±1% (+1.9%) |
| large-file |    0.23 G ±2% |    0.23 G ±1% (-0.2%) |  0.23 G ±0.9% (+1.3%) |
| react      |  3.14 G ±0.1% |  3.05 G ±0.1% (-2.8%) |  3.05 G ±0.1% (-0.3%) |
| vue        |  2.59 G ±0.0% |  2.52 G ±0.1% (-2.9%) |  2.52 G ±0.1% (+0.1%) |
| angular    |  8.92 G ±0.0% |  8.62 G ±0.0% (-3.3%) |  8.62 G ±0.1% (-0.0%) |
| svelte     |   46.93 G ±1% |   46.42 G ±1% (-1.1%) |   46.91 G ±1% (+1.1%) |
| astro      |   80.38 G ±2% |   81.81 G ±2% (+1.8%) | 74.68 G ±0.9% (-8.7%) |
| monorepo   | 53.98 G ±0.0% | 51.82 G ±0.0% (-4.0%) | 51.60 G ±0.0% (-0.4%) |
| sorting    |   13.10 G ±2% |   13.01 G ±4% (-0.7%) |   12.99 G ±1% (-0.1%) |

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
