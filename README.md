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

- **Run**: 2026-12-22 02:16 UTC, 2 rounds
- **Machine**: Neoverse-N2, 4 threads · Linux 7.0.0-1020-azure · Node.js v26.15.1
- **Versions**: Oxfmt 0.84.0 · Prettier 3.10.2 · @prettier/plugin-oxc 0.2.4 · bun fmt 1.5.0 · tidy 2.2.3
- **Times**: medians of every run, ± their standard deviation. ⚠️: some runs exited with an error

### Scenarios

| Scenario   | What                                                                                                                                                                                                                                                                                     | Files                                                                                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pre-commit | Pre-commit hook: 5 staged files. Startup dominates<br>[outline/outline@307b385](https://github.com/outline/outline/tree/307b385a98d56e95657797227660cf2ec080a664)                                                                                                                        | 5: md 1 · yml 1 · ts 1 · tsx 1 · json 1                                                                                                                           |
| large-file | Saving in an editor: one large file (TypeScript's parser.ts, 540 KB). From stdin to stdout, as editor integrations that call a CLI do: one thread, no file walk<br>[microsoft/TypeScript@1e4744d](https://github.com/microsoft/TypeScript/tree/1e4744d68260a7cb91b62b12edc3f6a2187faaf1) | 1: ts 1                                                                                                                                                           |
| react      | React app. TS/TSX with CSS-in-JS<br>[outline/outline@307b385](https://github.com/outline/outline/tree/307b385a98d56e95657797227660cf2ec080a664)                                                                                                                                          | 2,634: ts 1,688 · tsx 789 · js 67 · json 57 · md 23 · html 5 · yml 2 · mts 2 · mjs 1                                                                              |
| vue        | Vue app. `.vue` with TS and GraphQL<br>[hoppscotch/hoppscotch@f690151](https://github.com/hoppscotch/hoppscotch/tree/f690151d3f262c97305f87ddf141c6c39699b21e)                                                                                                                           | 2,052: ts 1,120 · vue 407 · graphql 229 · json 185 · js 39 · md 27 · scss 11 · mjs 10 · yaml 5 · yml 5 · html 5 · cjs 5 · mts 2 · css 2                           |
| angular    | Angular app. `.component.html` templates with TS, without the locale JSON (`messages.json`, half of the bytes)<br>[bitwarden/clients@995f53e](https://github.com/bitwarden/clients/tree/995f53e463da361b1921b653352b8912d295919c)                                                        | 9,167: ts 7,569 · component.html 871 · json 361 · md 118 · js 110 · mjs 60 · scss 27 · css 22 · html 21 · yml 4 · yaml 2 · mts 1 · tsx 1                          |
| svelte     | Svelte site. `.svelte` with TS, and Markdown<br>[sveltejs/svelte.dev@7fb7bc7](https://github.com/sveltejs/svelte.dev/tree/7fb7bc77f670eab419ca992eccc2b8d7b01138f6)                                                                                                                      | 1,690: md 644 · svelte 557 · js 182 · ts 144 · json 135 · css 19 · html 8 · yaml 1                                                                                |
| astro      | Astro docs with MDX. MDX (and Astro in it), which Oxfmt hands to Prettier for now<br>[withastro/starlight@088a13d](https://github.com/withastro/starlight/tree/088a13df05e6e34b893c1dc32edc7bf3ac18d397)                                                                                 | 885: mdx 306 · ts 273 · astro 92 · md 74 · json 73 · html 31 · mjs 19 · css 13 · jsonc 2 · yaml 1 · yml 1                                                         |
| monorepo   | Large TypeScript monorepo. A big codebase<br>[microsoft/vscode@1e465fd](https://github.com/microsoft/vscode/tree/1e465fd73617fe811d4f3e710107d4c77acd6404)                                                                                                                               | 19,425: ts 16,143 · json 1,060 · yaml 677 · css 580 · md 283 · tsx 254 · html 107 · js 103 · yml 103 · mts 91 · mjs 8 · cjs 5 · scss 4 · jsonc 3 · less 3 · jsx 1 |
| sorting    | Sorting imports, package.json and Tailwind classes. Oxfmt's built-in sorting vs Prettier with its plugins<br>[continuedev/continue@5522c6f](https://github.com/continuedev/continue/tree/5522c6f44ca0ac3528b37244818fbfa39b5af470)                                                       | 2,056: ts 1,426 · tsx 345 · json 92 · md 85 · js 63 · yaml 16 · css 10 · mjs 7 · html 6 · cjs 2 · yml 2 · jsx 2                                                   |

### Oxfmt and Prettier

Time, then peak memory (RSS):

| Scenario   |                Prettier |   Prettier + plugin-oxc |                  Oxfmt | Oxfmt speedup | Oxfmt sent to Prettier |
| ---------- | ----------------------: | ----------------------: | ---------------------: | ------------: | ---------------------: |
| pre-commit |    398 ms ±3%<br>127 MB |    340 ms ±3%<br>128 MB |     43 ms ±2%<br>96 MB |          9.3x |                      0 |
| large-file |    920 ms ±2%<br>240 MB |    651 ms ±2%<br>182 MB |     53 ms ±2%<br>84 MB |         17.4x |                      0 |
| react      |   22.60 s ±3%<br>490 MB | 18.35 s ±0.2%<br>315 MB |   275 ms ±3%<br>136 MB |         82.1x |                      0 |
| vue        |   23.30 s ±1%<br>424 MB | 19.65 s ±0.9%<br>366 MB |   253 ms ±5%<br>131 MB |         92.1x |                      0 |
| angular    |   83.39 s ±1%<br>492 MB |   74.13 s ±2%<br>345 MB |   1.32 s ±3%<br>137 MB |         63.4x |                      0 |
| svelte     |  16.13 s ±11%<br>416 MB |   14.79 s ±1%<br>383 MB |   173 ms ±4%<br>123 MB |         93.2x |                      0 |
| astro      | 11.75 s ±0.8%<br>459 MB | 11.27 s ±0.6%<br>389 MB | 3.76 s ±0.9%<br>875 MB |          3.1x |       307 of 885 files |
| monorepo   |  326.60 s ±1%<br>712 MB |  266.78 s ±2%<br>469 MB |   3.27 s ±1%<br>181 MB |         99.8x |                      0 |
| sorting    |   25.19 s ±7%<br>612 MB | 20.73 s ±0.7%<br>532 MB |   922 ms ±3%<br>409 MB |         27.3x |     179 of 2,056 files |

### For reference: bun fmt and tidy

Time (Oxfmt − startup: minus its time on a single, already formatted file, on the same runner; ≈ 0: within ±):

| Scenario   |      Oxfmt | Oxfmt − startup |     bun fmt |        tidy |
| ---------- | ---------: | --------------: | ----------: | ----------: |
| pre-commit |  43 ms ±2% |             ≈ 0 | 4.9 ms ±16% |  4.1 ms ±3% |
| large-file |  53 ms ±2% |          7.5 ms | 13 ms ±0.9% | 30 ms ±0.9% |
| react      | 275 ms ±3% |          233 ms |  256 ms ±3% |  247 ms ±3% |
| vue        | 253 ms ±5% |          211 ms |  240 ms ±3% |  222 ms ±2% |
| svelte     | 173 ms ±4% |          131 ms |  186 ms ±1% |  137 ms ±2% |
| monorepo   | 3.27 s ±1% |          3.23 s |  3.30 s ±2% |  3.74 s ±1% |

Startup:

| Tool                  | Runs as                                   |       Time | Peak memory (RSS) |
| --------------------- | ----------------------------------------- | ---------: | ----------------: |
| Prettier              | Node.js                                   | 100 ms ±3% |             69 MB |
| Prettier + plugin-oxc | Node.js, with a native addon (the parser) |  90 ms ±3% |             70 MB |
| Oxfmt                 | Node.js, with a native addon              |  43 ms ±3% |             85 MB |
| bun fmt               | Native binary                             | 2.0 ms ±6% |             22 MB |
| tidy                  | Native binary                             | 2.0 ms ±4% |              5 MB |

### Oxfmt releases

Instructions executed (median ± σ, then the change from the release before):

| Scenario   |        0.82.0 |                0.83.0 |                 0.84.0 |
| ---------- | ------------: | --------------------: | ---------------------: |
| pre-commit |    0.16 G ±2% |    0.16 G ±1% (-1.1%) |     0.16 G ±1% (+2.2%) |
| large-file |  0.23 G ±0.7% |    0.23 G ±2% (-0.1%) |     0.22 G ±1% (-3.5%) |
| react      |  3.03 G ±0.1% |  3.02 G ±0.0% (-0.5%) |   2.77 G ±0.1% (-8.2%) |
| vue        |  2.51 G ±0.1% |  2.51 G ±0.1% (+0.0%) |   2.32 G ±0.1% (-7.7%) |
| angular    |  8.56 G ±0.0% |  8.55 G ±0.1% (-0.1%) |   7.78 G ±0.0% (-9.0%) |
| svelte     | 45.66 G ±0.6% | 45.55 G ±0.5% (-0.2%) |  0.85 G ±0.3% (-98.1%) |
| astro      |   79.68 G ±1% | 75.80 G ±0.9% (-4.9%) |  75.49 G ±0.7% (-0.4%) |
| monorepo   | 51.39 G ±0.0% | 51.19 G ±0.0% (-0.4%) | 46.05 G ±0.0% (-10.0%) |
| sorting    |   12.12 G ±1% | 12.14 G ±0.5% (+0.1%) |  11.99 G ±0.6% (-1.2%) |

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
