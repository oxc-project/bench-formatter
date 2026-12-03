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

// oxfmt hands these languages to Prettier (for now), so both load the same plugins
const DELEGATED = {
  prettier: { plugins: ["prettier-plugin-svelte", "prettier-plugin-astro"].map(plugin) },
  oxfmt: { svelte: true, astro: true },
};
const TAILWIND_CONFIG = "gui/tailwind.config.cjs";
const tailwindConfig = join(WORK, "corpus", "features", "run", TAILWIND_CONFIG);

// - `files`: explicit paths, or every tracked file with one of `exts`
// - `config`: added to the base configs of Prettier and oxfmt (see `configsOf`)
// - `patch(dir)`: edits the snapshot so it formats outside of its repo
// - `reference`: also run bun fmt, tidy and Biome (only where they format every language)
export const SCENARIOS = [
  {
    name: "pre-commit",
    title: "A handful of staged files (Outline)",
    repo: "outline/outline",
    sha: "307b385a98d56e95657797227660cf2ec080a664",
    files: [
      "app/components/Avatar/Avatar.tsx",
      "server/models/User.ts",
      "shared/i18n/locales/en_US/translation.json",
      "README.md",
      ".github/workflows/ci.yml",
    ],
    reference: true,
  },
  {
    name: "app",
    title: "Web app (Outline)",
    repo: "outline/outline",
    sha: "307b385a98d56e95657797227660cf2ec080a664",
    exts: NATIVE_EXTS,
    reference: true,
  },
  {
    name: "monorepo",
    title: "Large monorepo (VS Code)",
    repo: "microsoft/vscode",
    sha: "1e465fd73617fe811d4f3e710107d4c77acd6404",
    exts: NATIVE_EXTS,
    reference: true,
  },
  {
    name: "svelte",
    title: "SvelteKit site (svelte.dev)",
    repo: "sveltejs/svelte.dev",
    sha: "7fb7bc77f670eab419ca992eccc2b8d7b01138f6",
    exts: [...NATIVE_EXTS, "svelte"],
    config: DELEGATED,
  },
  {
    name: "docs",
    title: "Docs site with MDX and Astro (Starlight)",
    repo: "withastro/starlight",
    sha: "088a13df05e6e34b893c1dc32edc7bf3ac18d397",
    exts: [...NATIVE_EXTS, "mdx", "astro"],
    config: DELEGATED,
  },
  {
    name: "features",
    title: "Sorting imports, package.json and Tailwind classes (Continue)",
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
  version: "2.1.2",
  release: {
    "linux-x64": [
      "x86_64-unknown-linux-musl",
      "22b5614076125a145b8a1ed462c9f57e1569294c386b8983d8487c187a619c81",
    ],
    "linux-arm64": [
      "aarch64-unknown-linux-musl",
      "5ac77494266756ce5f7951843d6233d8ff3903ef83ec0ed523907644ee4c3726",
    ],
    "darwin-arm64": [
      "aarch64-apple-darwin",
      "11a794cb4acf318588c2f121fc579fd5efdb576420a220856fdde326c2a6df5c",
    ],
    "darwin-x64": [
      "x86_64-apple-darwin",
      "f0ee7a897704ee99b5e374e7509f078c2b5034aa95bac151c8343b98384d5b81",
    ],
  },
};

// ---

export const PLATFORM = `${process.platform}-${process.arch}`;
const require = createRequire(import.meta.url);
export const pkgVersion = (pkg) => require(`${pkg}/package.json`).version;
const resolveIn = (pkg, sub) => createRequire(require.resolve(`${pkg}/package.json`)).resolve(sub);
const resolveBin = (pkg, bin) => join(dirname(require.resolve(`${pkg}/package.json`)), bin);

// Native binaries are run directly: Biome's npm `bin` is a Node.js launcher,
// and bun's needs a postinstall script we do not allow
const BUN_PKG =
  { "darwin-arm64": "darwin-aarch64", "linux-arm64": "linux-aarch64" }[PLATFORM] ?? PLATFORM;
export const BIN = {
  prettier: resolveBin("prettier", "bin/prettier.cjs"),
  oxfmt: resolveBin("oxfmt", "bin/oxfmt"),
  bun: () => resolveIn("bun", `@oven/bun-${BUN_PKG}/bin/bun`),
  biome: () => resolveIn("@biomejs/biome", `@biomejs/cli-${PLATFORM}/biome`),
  biomeNpm: resolveBin("@biomejs/biome", "bin/biome"),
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
  biome: {
    vcs: { enabled: false },
    linter: { enabled: false },
    assist: { enabled: false },
    formatter: { indentStyle: "space" },
    // Syntax Prettier accepts by default: parameter decorators (VS Code's DI), comments in .json
    javascript: { parser: { unsafeParameterDecoratorsEnabled: true } },
    json: { parser: { allowComments: true, allowTrailingCommas: true } },
  },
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
export const cfg = (s, tool) =>
  join(WORK, "configs", `bench.${tool}.${s.config ? s.name : "base"}.json`);

// Languages Biome does not format (bun fmt and tidy format every language of the `reference` scenarios).
// Only for `--refresh-excludes`: so Biome not taking a Markdown file does not exclude it for every tool
const BIOME_SKIPS = new Set(["scss", "less", "md", "yaml", "yml", "html", "vue"]);

// - `cli(s)`: argv up to the config
// - `write`: then formats the current directory in place (what `bench.mjs` times)
// - `stdin(path)`: then formats stdin as `path`, for `setup.mjs --refresh-excludes` to find,
//   one file at a time by exit code, the files a tool fails to format
// - `formats(ext)`: whether the tool takes the language at all (default: yes)
const tool = ({ name, cli, write, stdin, formats }) => ({
  name,
  run: (s, bin) => [...cli(s, bin), ...write],
  stdin: (s, p) => [...cli(s), ...stdin(p)],
  formats,
});
const prettier = (name, config) =>
  tool({
    name,
    cli: (s) => [BIN.prettier, "--config", cfg(s, config)],
    write: ["--write", "--log-level", "warn", "."],
    stdin: (p) => ["--stdin-filepath", p],
  });
export const TOOLS = {
  prettier: prettier("Prettier", "prettier"),
  "prettier+oxc": prettier("Prettier + plugin-oxc", "prettier-oxc"),
  oxfmt: tool({
    name: "oxfmt",
    cli: (s, bin = BIN.oxfmt) => [bin, "-c", cfg(s, "oxfmt")],
    write: ["."],
    stdin: (p) => [`--stdin-filepath=${p}`],
  }),
  bun: tool({
    name: "bun fmt",
    // Takes a Prettier config
    cli: (s) => [BIN.bun(), "fmt", "--no-script", "--config", cfg(s, "prettier")],
    write: ["."],
    stdin: (p) => [`--stdin-filepath=${p}`],
  }),
  tidy: tool({
    name: "tidy",
    cli: (s) => [BIN.tidy, "up", "--config", cfg(s, "tidy")],
    write: ["."],
    stdin: (p) => [`--stdin=${p}`],
  }),
  biome: tool({
    name: "Biome",
    cli: (s) => [BIN.biome(), "format", "--config-path", cfg(s, "biome")],
    write: ["--write", "--files-ignore-unknown=true", "."],
    stdin: (p) => [`--stdin-file-path=${p}`],
    formats: (ext) => !BIOME_SKIPS.has(ext),
  }),
};
export const MAIN_TOOLS = ["prettier", "prettier+oxc", "oxfmt"];
export const REFERENCE_TOOLS = ["bun", "tidy", "biome"];
export const toolsOf = (s) => [...MAIN_TOOLS, ...(s.reference ? REFERENCE_TOOLS : [])];
