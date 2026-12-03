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

Updated by CI.

<!-- BENCHMARK_RESULTS_END -->

# [Sponsored By](https://oxc.rs/sponsor)

<p align="center">
  <a href="https://oxc.rs/sponsor">
    <img src="https://raw.githubusercontent.com/oxc-project/sponsors/main/sponsors.svg" alt="Our sponsors" />
  </a>
</p>
