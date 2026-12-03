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
  readFileSync,
  rmSync,
  statSync,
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
  rmSync(join(WORK, "configs"), { recursive: true, force: true });
  mkdirSync(join(WORK, "configs"), { recursive: true });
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
  const dir = join(WORK, "repos", `${s.repo.replace("/", "__")}-${s.sha.slice(0, 7)}`);
  if (existsSync(join(dir, ".done"))) return dir;
  console.log(`Fetching ${s.repo}@${s.sha.slice(0, 7)}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  run("git", ["init", "-q"], { cwd: dir });
  run("git", ["fetch", "-q", "--depth=1", `https://github.com/${s.repo}`, s.sha], {
    cwd: dir,
    stdio: "inherit",
  });
  run("git", ["checkout", "-q", "FETCH_HEAD"], { cwd: dir });
  writeFileSync(join(dir, ".done"), "");
  return dir;
}

// The repo is only a source of files: formatter configs stay behind, so every tool runs with ours alone
// (every tool gets ours explicitly, but Biome still applies a nested `biome.json` with `"root": false`)
const CONFIG_FILE =
  /^(\.prettierrc.*|prettier\.config\..*|\.oxfmtrc.*|oxfmt\.config\..*|biome\.jsonc?|tidy\.(json|jsonc|toml)|bunfig\.toml|\.editorconfig)$/;
// oxfmt never formats lock files, so no tool gets them (the ones with an extension we take)
const LOCK_FILE = /^(package-lock\.json|pnpm-lock\.yaml)$/;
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
        !CONFIG_FILE.test(basename(f)) &&
        !LOCK_FILE.test(basename(f)) &&
        !excludes.has(f),
    )
    .filter((f) => {
      const st = statSync(join(repoDir, f), { throwIfNoEntry: false });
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

// Each file through each tool that takes it, on stdin: exit code 0 = formatted, anything else = rejected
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
      for (const t of toolsOf(s).filter((t) => TOOLS[t].formats?.(extname(f).slice(1)) ?? true)) {
        const [cmd, ...args] = TOOLS[t].stdin(s, f);
        const code = await new Promise((resolve) => {
          const p = spawn(cmd, args, { cwd, stdio: ["pipe", "ignore", "ignore"] });
          p.on("close", resolve);
          p.stdin.on("error", () => {}); // a tool may exit before reading everything
          p.stdin.end(source);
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
