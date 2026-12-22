import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = dirname(fileURLToPath(import.meta.url));
// Outside of any git repo, so no tool skips the corpus through an ignore file
export const WORK = process.env.BENCH_WORK_DIR ?? join(tmpdir(), "bench-formatter");

// Languages every compared tool formats natively, Prettier included
const NATIVE_EXTS = [
  "js",
  "jsx",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "mts",
  "cts",
  "json",
  "jsonc",
  "css",
  "scss",
  "less",
  "md",
  "yaml",
  "yml",
  "html",
  "vue",
  "graphql",
  "gql",
];

const plugin = (name) => fileURLToPath(import.meta.resolve(name));
export const corpusDir = (s) => join(WORK, "corpus", s.name);

// oxfmt hands MDX to Prettier (for now), so both load the same plugins:
// `astro` formats Astro code blocks in MDX.
// oxfmt formats `.astro` files itself since 0.83 and `.svelte` files since 0.84,
// and through the plugins before (the older releases compared).
// Either way it needs `@astrojs/compiler-rs`, which can go to ^0.6 (#251) once 0.83 is the oldest release compared
const DELEGATED = {
  prettier: { plugins: ["prettier-plugin-svelte", "prettier-plugin-astro"].map(plugin) },
  oxfmt: { svelte: true, astro: true },
};
const TAILWIND_CONFIG = "gui/tailwind.config.cjs";
const tailwindConfig = join(WORK, "corpus", "sorting", "run", TAILWIND_CONFIG);

// - `name`: in every results table; `title`: the situation, and `note`: what to look at, in the scenarios table
// - `files`: explicit paths (none under a dot path, see `DOT_PATH` in `setup.mjs`), or every tracked file with one of `exts`,
//   minus dot paths and the paths `ignore` matches
// - `stdin`: format the one file in `files` from stdin to stdout
// - `config`: added to the base configs of Prettier and oxfmt (see `configsOf`)
// - `patch(dir)`: edits the snapshot so it formats outside of its repo
// - `reference`: also run bun fmt and tidy (only where they format every language, frameworks' included)
//
// In use cases, then frameworks, then size and features
export const SCENARIOS = [
  {
    name: "pre-commit",
    title: "Pre-commit hook: 5 staged files",
    note: "Startup dominates",
    repo: "outline/outline",
    sha: "307b385a98d56e95657797227660cf2ec080a664",
    files: [
      "app/components/Avatar/Avatar.tsx",
      "server/models/User.ts",
      "shared/i18n/locales/en_US/translation.json",
      "README.md",
      "docker-compose.yml",
    ],
    reference: true,
  },
  {
    name: "large-file",
    title: "Saving in an editor: one large file (TypeScript's parser.ts, 540 KB)",
    note: "From stdin to stdout, as editor integrations that call a CLI do: one thread, no file walk",
    repo: "microsoft/TypeScript",
    sha: "1e4744d68260a7cb91b62b12edc3f6a2187faaf1",
    // Over `MAX_FILE_BYTES`, which only applies to `exts`
    files: ["src/compiler/parser.ts"],
    stdin: true,
    reference: true,
  },
  {
    name: "react",
    title: "React app",
    note: "TS/TSX with CSS-in-JS",
    repo: "outline/outline",
    sha: "307b385a98d56e95657797227660cf2ec080a664",
    exts: NATIVE_EXTS,
    reference: true,
  },
  {
    name: "vue",
    title: "Vue app",
    note: "`.vue` with TS and GraphQL",
    repo: "hoppscotch/hoppscotch",
    sha: "f690151d3f262c97305f87ddf141c6c39699b21e",
    exts: NATIVE_EXTS,
    reference: true,
  },
  // Not `reference`: tidy formats Angular templates as plain HTML
  {
    name: "angular",
    title: "Angular app",
    note: "`.component.html` templates with TS, without the locale JSON (`messages.json`, half of the bytes)",
    repo: "bitwarden/clients",
    sha: "995f53e463da361b1921b653352b8912d295919c",
    exts: NATIVE_EXTS,
    ignore: /\/_?locales\/[^/]+\/messages\.json$/,
  },
  {
    name: "svelte",
    title: "Svelte app",
    note: "`.svelte` with TS",
    repo: "appwrite/console",
    sha: "843f17e6e0ebe1f6c6ef01efa1ec96ae9bb2f85c",
    exts: [...NATIVE_EXTS, "svelte"],
    config: DELEGATED,
    reference: true,
  },
  // Not `reference`: bun fmt does not format `.astro`, nor tidy `.mdx`
  {
    name: "astro",
    title: "Astro docs site",
    note: "`.astro`, MDX and some Markdown, without the API reference data (JSON, half of the bytes). Oxfmt hands MDX to Prettier for now",
    repo: "microsoft/aspire.dev",
    sha: "e6083b2d36395fc208bf4cc7499ff10053dda0f3",
    exts: [...NATIVE_EXTS, "mdx", "astro"],
    ignore: /^src\/frontend\/src\/data\/.*\.json$/,
    config: DELEGATED,
  },
  {
    name: "markdown",
    title: "Markdown docs",
    note: "MDN's pages, with code blocks",
    repo: "mdn/content",
    sha: "278a25ce377afe73bfce1d83bfa03e48aacd3536",
    exts: NATIVE_EXTS,
    reference: true,
  },
  {
    name: "monorepo",
    title: "Large TypeScript monorepo",
    note: "A big codebase",
    repo: "microsoft/vscode",
    sha: "1e465fd73617fe811d4f3e710107d4c77acd6404",
    exts: NATIVE_EXTS,
    reference: true,
  },
  {
    name: "sorting",
    title: "Sorting imports, package.json and Tailwind classes",
    note: "Oxfmt's built-in sorting vs Prettier with its plugins",
    repo: "continuedev/continue",
    sha: "5522c6f44ca0ac3528b37244818fbfa39b5af470",
    exts: NATIVE_EXTS,
    // Built in to oxfmt, plugins for Prettier
    config: {
      prettier: {
        importOrder: [
          "<TYPES>",
          "<BUILTIN_MODULES>",
          "<THIRD_PARTY_MODULES>",
          "<TYPES>^(@|~)(/.*)?$",
          "^(@|~)(/.*)?$",
          "^[.]",
        ],
        importOrderTypeScriptVersion: "5.0.0",
        importOrderParserPlugins: ["typescript", "jsx", "decorators"],
        tailwindConfig,
        tailwindFunctions: ["cn"],
        plugins: [
          "prettier-plugin-packagejson",
          "@ianvs/prettier-plugin-sort-imports",
          // Must come last
          "prettier-plugin-tailwindcss",
        ].map(plugin),
      },
      oxfmt: {
        sortImports: true,
        sortPackageJson: true,
        sortTailwindcss: { config: tailwindConfig, functions: ["cn"] },
      },
    },
    // tailwindcss is not installed, and this import is unused
    patch: (dir) => {
      const file = join(dir, TAILWIND_CONFIG);
      writeFileSync(
        file,
        readFileSync(file, "utf8").replace(/^.*require\("tailwindcss\/defaultTheme"\).*\n/m, ""),
      );
    },
  },
];

// Files above this are generated or stress fixtures, not code people format
export const MAX_FILE_BYTES = 512 * 1024;
// oxfmt releases to compare: the installed one and the ones before it
export const OXFMT_VERSIONS = 3;
// Runs per round: as many as fit in this budget, within [1, 10]
export const ROUND_BUDGET_SEC = Number(process.env.ROUND_BUDGET_SEC ?? 30);
export const ROUNDS = Number(process.env.ROUNDS ?? 2);
// Runs per round of the older oxfmt releases (no cooldown)
export const OLDER_RUNS = 3;
// After each write run, `sync` and sleep as long as the run took, up to this
export const COOLDOWN_CAP_SEC = 20;

// Per platform: [target, sha256 of the archive]
export const TIDY = {
  version: "2.2.3",
  release: {
    "linux-x64": [
      "x86_64-unknown-linux-musl",
      "66496ec3eb5eb2c7854e21d00492f3f12459880f0e2d2be789aaa6eaecc66466",
    ],
    "linux-arm64": [
      "aarch64-unknown-linux-musl",
      "42068e165293012a294907024f221f14a88318e4c32def0e8fa8e2c422db850d",
    ],
    "darwin-arm64": [
      "aarch64-apple-darwin",
      "7a9f96cca66dd1add2cab46b378cf602b44634e509dc79e641343dd973ad2afb",
    ],
    "darwin-x64": [
      "x86_64-apple-darwin",
      "6a707a035fd2f5cbe6fcbb168b09f9dcd763d203a8680d09ebc2c79a029c869b",
    ],
  },
};

// ---

export const PLATFORM = `${process.platform}-${process.arch}`;
const require = createRequire(import.meta.url);
export const pkgVersion = (pkg) => require(`${pkg}/package.json`).version;
const resolveIn = (pkg, sub) => createRequire(require.resolve(`${pkg}/package.json`)).resolve(sub);
const resolveBin = (pkg, bin) => join(dirname(require.resolve(`${pkg}/package.json`)), bin);

// Each tool as its docs install it first: the npm package, but bun's native binary
// (its npm `bin` needs a postinstall script we do not allow)
const BUN_PKG =
  { "darwin-arm64": "darwin-aarch64", "linux-arm64": "linux-aarch64" }[PLATFORM] ?? PLATFORM;
export const BIN = {
  prettier: resolveBin("prettier", "bin/prettier.cjs"),
  oxfmt: resolveBin("oxfmt", "bin/oxfmt"),
  bun: () => resolveIn("bun", `@oven/bun-${BUN_PKG}/bin/bun`),
  tidy: join(WORK, "tools", `tidy-${TIDY.version}`, "tidy"),
  oxfmtAt: (version) => join(WORK, "tools", `oxfmt-${version}`, "node_modules/oxfmt/bin/oxfmt"),
};

// ---

// Prettier's defaults, spelled out where a tool differs
const BASE = {
  prettier: {},
  oxfmt: { printWidth: 80, sortPackageJson: false },
  // tidy formats JSDoc comments by default, which Prettier and oxfmt do not
  tidy: { js: { jsdoc: false } },
};
export function configsOf(s) {
  const prettier = { ...BASE.prettier, ...s.config?.prettier };
  const oxc = plugin("@prettier/plugin-oxc");
  return {
    ...BASE,
    prettier,
    "prettier-oxc": { ...prettier, plugins: [oxc, ...(prettier.plugins ?? [])] },
    oxfmt: { ...BASE.oxfmt, ...s.config?.oxfmt },
  };
}
// Names no tool looks for on its own: each one gets its config only through its flag
export const cfg = (s, tool) => join(WORK, `bench.${tool}.${s.config ? s.name : "base"}.json`);

// - `run(s, bin?, target = ".")`: argv that formats `target` in place:
//   the current directory for `bench.mjs`, one file at a time for `setup.mjs --refresh-excludes`
// - `stdin(s, bin?, path)`: argv that formats stdin as `path` to stdout (`stdin` scenarios)
const tool = ({ name, cli, write = [], stdin = (p) => [`--stdin-filepath=${p}`] }) => ({
  name,
  run: (s, bin, target = ".") => [...cli(s, bin), ...write, target],
  stdin: (s, bin, path) => [...cli(s, bin), ...stdin(path)],
});
const prettier = (name, config) =>
  tool({
    name,
    cli: (s) => [BIN.prettier, "--config", cfg(s, config)],
    write: ["--write", "--log-level", "warn"],
  });
export const TOOLS = {
  prettier: prettier("Prettier", "prettier"),
  "prettier+oxc": prettier("Prettier + plugin-oxc", "prettier-oxc"),
  oxfmt: tool({
    name: "Oxfmt",
    cli: (s, bin = BIN.oxfmt) => [bin, "-c", cfg(s, "oxfmt")],
  }),
  bun: tool({
    name: "bun fmt",
    // Takes a Prettier config
    cli: (s) => [BIN.bun(), "fmt", "--no-script", "--config", cfg(s, "prettier")],
  }),
  tidy: tool({
    name: "tidy",
    cli: (s) => [BIN.tidy, "up", "--config", cfg(s, "tidy")],
    stdin: (p) => [`--stdin=${p}`],
  }),
};
export const MAIN_TOOLS = ["prettier", "prettier+oxc", "oxfmt"];
export const REFERENCE_TOOLS = ["bun", "tidy"];
export const toolsOf = (s) => [...MAIN_TOOLS, ...(s.reference ? REFERENCE_TOOLS : [])];
