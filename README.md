# JavaScript/TypeScript Formatter Benchmark

Comparing execution time and memory usage of **Prettier**, **Biome**, and **Oxfmt**.

## Formatters

- [Prettier](https://prettier.io/)
- [Prettier](https://prettier.io/) + @prettier/plugin-oxc
- [Biome](https://biomejs.dev/) Formatter
- [Oxfmt](https://oxc.rs)

## Run

```bash
# Run all benchmarks
# Automatically setup fixture if not exists
pnpm run bench

# Or explicit benchmark with manual setup
./init.sh
node ./bench-large-single-file/bench.mjs
node ./bench-js-no-embedded/bench.mjs
node ./bench-mixed-embedded/bench.mjs
node ./bench-full-features/bench.mjs
```

## Notes

- Each formatter runs on the exact same codebase state (git reset between runs)
- Times include both parsing and formatting of all matched files
- Memory measurements track peak resident set size (RSS) during execution
- I intended to bench checker.ts, but it appears to be running for a very long time or stuck with 100% CPU.

## Benchmark Details

- **Test Data**:
  - TypeScript compiler's [parser.ts](https://github.com/microsoft/TypeScript/blob/v5.9.2/src/compiler/parser.ts) (~13.7K lines, single large file)
  - [Outline](https://github.com/outline/outline) repository (JS/JSX/TS/TSX only)
  - [Storybook](https://github.com/storybookjs/storybook) repository (mixed with embedded languages)
  - [Continue](https://github.com/continuedev/continue) repository (full features: sort imports + Tailwind CSS)
- **Methodology**:
  - Multiple warmup runs before measurement
  - Multiple benchmark runs for statistical accuracy
  - Git reset before each run to ensure identical starting conditions
  - Memory usage measured using GNU time (peak RSS)
  - Local binaries via `./node_modules/.bin/`

## Versions

- **Prettier**: 3.10.1
- **Biome**: 2.6.9
- **Oxfmt**: 0.81.0

## Results

<!-- BENCHMARK_RESULTS_START -->

```
=========================================
Benchmarking Large Single File
=========================================

Target: TypeScript compiler parser.ts (~540KB)
- 2 warmup runs, 5 benchmark runs
- Copy original before each run

Benchmark 1: prettier
  Time (mean ± σ):      1.091 s ±  0.090 s    [User: 2.029 s, System: 0.188 s]
  Range (min … max):    1.038 s …  1.250 s    5 runs

Benchmark 2: prettier+oxc-parser
  Time (mean ± σ):     704.4 ms ±   7.8 ms    [User: 1086.8 ms, System: 120.3 ms]
  Range (min … max):   693.1 ms … 712.6 ms    5 runs

Benchmark 3: biome
  Time (mean ± σ):     107.6 ms ±   0.7 ms    [User: 71.5 ms, System: 41.5 ms]
  Range (min … max):   106.6 ms … 108.3 ms    5 runs

Benchmark 4: oxfmt
  Time (mean ± σ):      71.1 ms ±   1.4 ms    [User: 48.3 ms, System: 25.6 ms]
  Range (min … max):    69.3 ms …  72.8 ms    5 runs

Summary
  oxfmt ran
    1.51 ± 0.03 times faster than biome
    9.91 ± 0.22 times faster than prettier+oxc-parser
   15.35 ± 1.30 times faster than prettier

Memory Usage:
  prettier: 247.2 MB (min: 238.5 MB, max: 252.5 MB)
  prettier+oxc-parser: 183.3 MB (min: 182.6 MB, max: 184.3 MB)
  biome: 50.5 MB (min: 50.3 MB, max: 50.6 MB)
  oxfmt: 94.8 MB (min: 94.6 MB, max: 95.0 MB)

Large single file benchmark complete!


=========================================
Benchmarking JS/TS (no embedded)
=========================================

Target: Outline repository (js/ts/tsx only)
- 3 warmup runs, 10 benchmark runs
- Git reset before each run

Benchmark 1: prettier
  Time (mean ± σ):     20.952 s ±  0.356 s    [User: 34.631 s, System: 0.917 s]
  Range (min … max):   20.552 s … 21.634 s    10 runs

Benchmark 2: prettier+oxc-parser
  Time (mean ± σ):     16.324 s ±  0.409 s    [User: 22.290 s, System: 0.852 s]
  Range (min … max):   15.789 s … 17.062 s    10 runs

Benchmark 3: biome
  Time (mean ± σ):     985.6 ms ±  99.8 ms    [User: 2951.0 ms, System: 454.5 ms]
  Range (min … max):   929.3 ms … 1196.8 ms    10 runs

Benchmark 4: oxfmt
  Time (mean ± σ):     355.6 ms ±   3.7 ms    [User: 916.6 ms, System: 292.0 ms]
  Range (min … max):   352.7 ms … 365.7 ms    10 runs

Summary
  oxfmt ran
    2.77 ± 0.28 times faster than biome
   45.91 ± 1.24 times faster than prettier+oxc-parser
   58.93 ± 1.17 times faster than prettier

Memory Usage:
  prettier: 425.3 MB (min: 401.0 MB, max: 462.6 MB)
  prettier+oxc-parser: 278.3 MB (min: 260.4 MB, max: 308.5 MB)
  biome: 192.1 MB (min: 191.6 MB, max: 192.8 MB)
  oxfmt: 132.6 MB (min: 124.2 MB, max: 141.1 MB)

JS/TS (no embedded) benchmark complete!


=========================================
Benchmarking Mixed (embedded)
=========================================

Target: Storybook repository (mixed with embedded languages)
- 1 warmup runs, 3 benchmark runs
- Git reset before each run

Benchmark 1: prettier+oxc-parser
  Time (mean ± σ):     61.744 s ±  0.871 s    [User: 79.106 s, System: 3.214 s]
  Range (min … max):   61.157 s … 62.744 s    3 runs

Benchmark 2: oxfmt
  Time (mean ± σ):      4.731 s ±  0.056 s    [User: 16.509 s, System: 1.521 s]
  Range (min … max):    4.674 s …  4.787 s    3 runs

Summary
  oxfmt ran
   13.05 ± 0.24 times faster than prettier+oxc-parser

Memory Usage:
  prettier+oxc-parser: 1316.0 MB (min: 1315.7 MB, max: 1316.4 MB)
  oxfmt: 797.6 MB (min: 772.8 MB, max: 828.7 MB)

Mixed (embedded) benchmark complete!


=========================================
Benchmarking Full features
=========================================

Target: Continue repository (full features)
- 1 warmup runs, 3 benchmark runs
- Git reset before each run

Benchmark 1: prettier+oxc-parser
  Time (mean ± σ):     34.994 s ±  0.857 s    [User: 46.115 s, System: 2.688 s]
  Range (min … max):   34.076 s … 35.772 s    3 runs

Benchmark 2: oxfmt
  Time (mean ± σ):      3.355 s ±  0.080 s    [User: 11.681 s, System: 0.964 s]
  Range (min … max):    3.305 s …  3.447 s    3 runs

Summary
  oxfmt ran
   10.43 ± 0.36 times faster than prettier+oxc-parser

Memory Usage:
  prettier+oxc-parser: 620.9 MB (min: 569.6 MB, max: 715.8 MB)
  oxfmt: 770.3 MB (min: 765.5 MB, max: 779.8 MB)

Full features benchmark complete!

=========================================
All benchmarks complete!
=========================================
```

<!-- BENCHMARK_RESULTS_END -->

# [Sponsored By](https://oxc.rs/sponsor)

<p align="center">
  <a href="https://oxc.rs/sponsor">
    <img src="https://raw.githubusercontent.com/oxc-project/sponsors/main/sponsors.svg" alt="Our sponsors" />
  </a>
</p>
