// Prepares everything `bench.mjs` needs under `WORK`:
// configs, tidy and older oxfmt releases, the repos at their pinned commits, and one snapshot per scenario.
//
//   node setup.mjs                         # idempotent
//   node setup.mjs --refresh-excludes [name...]
//     Rewrites `excludes/<scenario>.txt`: the files any compared tool fails to format (run after bumping a `sha`)
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  lstatSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import {
  BIN,
  MAX_FILE_BYTES,
  OXFMT_VERSIONS,
  PLATFORM,
  ROOT,
  SCENARIOS,
  TIDY,
  TOOLS,
  WORK,
  cfg,
  configsOf,
  corpusDir,
  pkgVersion,
  toolsOf,
} from "./config.mjs";

const run = (cmd, args, opts) => execFileSync(cmd, args, { encoding: "utf8", ...opts });

export const versionsFile = join(WORK, "tools", "oxfmt-versions.json");

function writeConfigs() {
  mkdirSync(WORK, { recursive: true });
  for (const f of readdirSync(WORK)) if (/^bench\..+\.json$/.test(f)) rmSync(join(WORK, f));
  // The base configs, and those of each scenario that adds to them
  for (const s of [{}, ...SCENARIOS.filter((s) => s.config)]) {
    for (const [tool, config] of Object.entries(configsOf(s))) {
      writeFileSync(cfg(s, tool), JSON.stringify(config, null, 2));
    }
  }
}

async function installTidy() {
  if (existsSync(BIN.tidy)) return;
  const [target, expected] = TIDY.release[PLATFORM] ?? [];
  if (!target) throw new Error(`tidy: no release pinned for ${PLATFORM}`);
  const url = `https://github.com/lukeed/tidy/releases/download/v${TIDY.version}/tidy-${target}.tar.gz`;
  console.log(`Downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`tidy: ${res.status} ${url}`);
  const archive = Buffer.from(await res.arrayBuffer());
  const sha256 = createHash("sha256").update(archive).digest("hex");
  if (sha256 !== expected) throw new Error(`tidy: sha256 mismatch (${sha256})`);
  const dir = dirname(BIN.tidy);
  mkdirSync(dir, { recursive: true });
  run("tar", ["-xzf", "-", "tidy"], { cwd: dir, input: archive });
}

// The installed oxfmt and the stable releases right before it, oldest first
function installOlderOxfmt() {
  const current = pkgVersion("oxfmt");
  // In semver order
  const all = JSON.parse(run("npm", ["view", "oxfmt", "versions", "--json"]));
  const versions = [
    ...all
      .slice(0, all.indexOf(current))
      .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
      .slice(-(OXFMT_VERSIONS - 1)),
    current,
  ];
  for (const v of versions.slice(0, -1)) {
    if (existsSync(BIN.oxfmtAt(v))) continue;
    console.log(`Installing oxfmt@${v}`);
    // Its optional peers, as the root has them
    const peers = ["svelte", "@astrojs/compiler-rs"].map((p) => `${p}@${pkgVersion(p)}`);
    run(
      "npm",
      [
        "install",
        "--prefix",
        join(WORK, "tools", `oxfmt-${v}`),
        "--no-audit",
        "--no-fund",
        "--ignore-scripts",
        `oxfmt@${v}`,
        ...peers,
      ],
      { stdio: "inherit" },
    );
  }
  writeFileSync(versionsFile, JSON.stringify(versions));
}

function cloneRepo(s) {
  // With `files`, only those (a sparse checkout, in a directory of its own)
  const id = `${s.repo.replace("/", "__")}-${s.sha.slice(0, 7)}${s.files ? `-${s.name}` : ""}`;
  const dir = join(WORK, "repos", id);
  if (existsSync(join(dir, ".done"))) return dir;
  console.log(`Fetching ${s.repo}@${s.sha.slice(0, 7)}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  run("git", ["init", "-q"], { cwd: dir });
  if (s.files) {
    run("git", ["sparse-checkout", "set", "--no-cone", ...s.files.map((f) => `/${f}`)], {
      cwd: dir,
    });
  }
  const filter = s.files ? ["--filter=blob:none"] : [];
  run("git", ["fetch", "-q", "--depth=1", ...filter, `https://github.com/${s.repo}`, s.sha], {
    cwd: dir,
    stdio: "inherit",
  });
  run("git", ["checkout", "-q", "FETCH_HEAD"], { cwd: dir });
  writeFileSync(join(dir, ".done"), "");
  return dir;
}

// The repo is only a source of files: formatter configs stay behind, so every tool runs with ours alone
const CONFIG_FILE =
  /^(\.prettierrc.*|prettier\.config\..*|\.oxfmtrc.*|oxfmt\.config\..*|tidy\.(json|jsonc|toml)|bunfig\.toml|\.editorconfig)$/;
// oxfmt never formats lock files, so no tool gets them (the ones with an extension we take)
const LOCK_FILE = /^(package-lock\.json|pnpm-lock\.yaml)$/;
// Dot files and directories (`.github/`): tidy skips them when it walks a directory, so no tool gets them
const DOT_PATH = /(^|\/)\./;
const excludesFile = (s) => join(ROOT, "excludes", `${s.name}.txt`);
const readExcludes = (s) => {
  const file = excludesFile(s);
  const lines = existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
  return new Set(lines.map((l) => l.replace(/\s+#.*$/, "")).filter(Boolean));
};

function selectFiles(s, repoDir, excludes) {
  if (s.files) return s.files;
  const exts = new Set(s.exts);
  return run("git", ["ls-files", "-z"], { cwd: repoDir, maxBuffer: 1 << 28 })
    .split("\0")
    .filter(
      (f) =>
        f &&
        exts.has(extname(f).slice(1)) &&
        !DOT_PATH.test(f) &&
        !CONFIG_FILE.test(basename(f)) &&
        !LOCK_FILE.test(basename(f)) &&
        !excludes.has(f) &&
        !s.ignore?.test(f),
    )
    .filter((f) => {
      // Not symlinks: they would point outside the corpus, or to a file already in it
      const st = lstatSync(join(repoDir, f), { throwIfNoEntry: false });
      return st?.isFile() && st.size <= MAX_FILE_BYTES;
    });
}

// `pristine/` is restored into `run/` before every timed run
function buildCorpus(s, repoDir, excludes = readExcludes(s)) {
  const files = selectFiles(s, repoDir, excludes);
  const stamp = createHash("sha256")
    .update(`${s.sha}\n${files.join("\n")}`)
    .digest("hex");
  const dir = corpusDir(s);
  const stampFile = join(dir, "stamp");
  if (existsSync(stampFile) && readFileSync(stampFile, "utf8") === stamp) return files;
  console.log(`Building corpus ${s.name}: ${files.length} files`);
  rmSync(dir, { recursive: true, force: true });
  for (const f of files) {
    mkdirSync(dirname(join(dir, "pristine", f)), { recursive: true });
    cpSync(join(repoDir, f), join(dir, "pristine", f));
  }
  s.patch?.(join(dir, "pristine"));
  writeFileSync(stampFile, stamp);
  return files;
}

export const restoreArgv = (s) => [
  "rsync",
  "-a",
  "--delete",
  `${corpusDir(s)}/pristine/`,
  `${corpusDir(s)}/run/`,
];
export const restore = (s) => run(restoreArgv(s)[0], restoreArgv(s).slice(1));

// Each file through each tool, in place as `bench.mjs` runs them (except `stdin` scenarios; stdin can differ, e.g. in which config applies):
// exit code 0 = formatted, anything else = rejected
async function refreshExcludes(s, repoDir) {
  const files = buildCorpus(s, repoDir, new Set());
  // In `run/`, where a config may point (the Tailwind config)
  restore(s);
  const cwd = join(corpusDir(s), "run");
  const rejected = new Map();
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const f = files[next++];
      const source = readFileSync(join(cwd, f));
      for (const t of toolsOf(s)) {
        writeFileSync(join(cwd, f), source);
        const [cmd, ...args] = TOOLS[t].run(s, undefined, f);
        const code = await new Promise((resolve) => {
          spawn(cmd, args, { cwd, stdio: "ignore" }).on("close", resolve);
        });
        if (code !== 0) rejected.set(f, [...(rejected.get(f) ?? []), t]);
      }
      if (next % 2000 === 0) console.log(`  ${next}/${files.length}`);
    }
  };
  await Promise.all(Array.from({ length: availableParallelism() }, worker));
  const lines = [...rejected]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([f, ts]) => `${f}  # ${ts.sort().join(", ")}`);
  mkdirSync(dirname(excludesFile(s)), { recursive: true });
  writeFileSync(excludesFile(s), lines.length ? `${lines.join("\n")}\n` : "");
  console.log(`${s.name}: ${lines.length} of ${files.length} files excluded`);
}

async function main() {
  const args = process.argv.slice(2);
  const refresh = args[0] === "--refresh-excludes";
  const only = (refresh ? args.slice(1) : args).filter((a) => !a.startsWith("-"));
  const scenarios = SCENARIOS.filter((s) => !only.length || only.includes(s.name));

  writeConfigs();
  await installTidy();
  installOlderOxfmt();
  for (const s of scenarios) {
    const repoDir = cloneRepo(s);
    if (refresh) await refreshExcludes(s, repoDir);
    buildCorpus(s, repoDir);
  }
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
