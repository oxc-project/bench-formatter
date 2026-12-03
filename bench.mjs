// Times every scenario prepared by `setup.mjs`, and writes `WORK/results.json`.
//
//   node bench.mjs [name...]
//
// - Each tool formats a fresh copy of the corpus in place (`--prepare` restores it)
// - After each run: `sync`, then sleep as long as the run took (capped), so writes and heat do not leak into the next run
//   (not for older oxfmt releases: they are compared by instructions, see `OLDER_RUNS`)
// - Each command gets its own hyperfine per round, and the order rotates between rounds
// - hyperfine 2 records wall/user time, peak RSS and (where the OS exposes them) instructions
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, release, type } from "node:os";
import { extname, join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import {
  BIN,
  COOLDOWN_CAP_SEC,
  MAIN_TOOLS,
  OLDER_RUNS,
  REFERENCE_TOOLS,
  ROUND_BUDGET_SEC,
  ROUNDS,
  SCENARIOS,
  TIDY,
  TOOLS,
  WORK,
  corpusDir,
  pkgVersion,
  toolsOf,
} from "./config.mjs";
import { merge, render } from "./report.mjs";
import { restore, restoreArgv, versionsFile } from "./setup.mjs";

const RAW = join(WORK, "raw");
const quote = (a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replaceAll("'", `'\\''`)}'`);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
// Sample standard deviation, as hyperfine's σ
const stddev = (xs) => {
  if (xs.length < 2) return null;
  const mean = xs.reduce((a, b) => a + b) / xs.length;
  return Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (xs.length - 1));
};
// After a run that took `sec`
const cooldownArgv = (sec) => [
  "sh",
  "-c",
  `sync; sleep ${Math.min(sec, COOLDOWN_CAP_SEC).toFixed(2)}`,
];

// commands: { label, argv, runs, cooldown? (seconds) } -> { [label]: stats }, merged over rounds
function measure(group, commands, { cwd, prepare, input, warmup = 0 }) {
  const n = commands.length;
  const files = Object.fromEntries(commands.map((c) => [c.label, []]));
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 0; i < n; i++) {
      const c = commands[(i + Math.floor((round * n) / ROUNDS)) % n];
      const file = join(RAW, `${group}.${c.label}.${round}.json`);
      files[c.label].push(file);
      process.stdout.write(
        `  [${group}] ${c.label} (round ${round + 1}/${ROUNDS}, ${c.runs} runs)`,
      );
      const start = performance.now();
      const { status, stderr } = spawnSync(
        "hyperfine",
        [
          "-N",
          "--style=none",
          "--ignore-failure",
          `--warmup=${warmup}`,
          `--runs=${c.runs}`,
          `--export-json=${file}`,
          ...(prepare ? ["--prepare", prepare] : []),
          ...(input ? ["--input", input] : []),
          ...(c.cooldown ? ["--conclude", cooldownArgv(c.cooldown).map(quote).join(" ")] : []),
          c.argv.map(quote).join(" "),
        ],
        { cwd, encoding: "utf8", stdio: ["ignore", "ignore", "pipe"] },
      );
      // With the restores and cooldowns
      console.log(`: ${((performance.now() - start) / 1000).toFixed(1)} s`);
      // After the line above, so its warnings do not split it
      process.stderr.write(stderr);
      if (status !== 0) throw new Error(`hyperfine exited with ${status}`);
    }
  }
  return Object.fromEntries(Object.entries(files).map(([label, fs]) => [label, stats(fs)]));
}

function stats(files) {
  const ms = files.flatMap((f) => JSON.parse(readFileSync(f, "utf8")).results[0].measurements);
  const col = (key) => ms.map((m) => m[key]?.value).filter((v) => v !== undefined);
  const dist = (xs) => ({ median: median(xs), stddev: stddev(xs) });
  const instructions = col("instructions");
  const wall = col("time_wall_clock");
  return {
    n: ms.length,
    failures: ms.filter((m) => m.exit_code !== 0).length,
    wall: { min: Math.min(...wall), ...dist(wall) },
    user: dist(col("time_user")),
    rss: median(col("memory_peak_resident")),
    instructions: instructions.length ? dist(instructions) : null,
  };
}

// Files oxfmt sent (in whole or in part) to Prettier, from its own tracing spans
function countDelegated(s) {
  restore(s);
  const [cmd, ...args] = TOOLS.oxfmt.run(s);
  const { stderr } = spawnSync(cmd, args, {
    cwd: join(corpusDir(s), "run"),
    env: { ...process.env, OXC_LOG: "oxfmt=debug" },
    encoding: "utf8",
    maxBuffer: 1 << 30,
  });
  const paths = new Set();
  for (const line of stripVTControlCharacters(stderr).split("\n")) {
    if (/oxfmt::external::(format_file|format_embedded_doc|sort_tailwind)\b/.test(line)) {
      paths.add(line.match(/path=([^\s}]+)/)?.[1] ?? line);
    }
  }
  return paths.size;
}

// One untimed run per command: a warmup, and how long its runs and cooldowns should be
function probe(s, commands, input) {
  const cwd = join(corpusDir(s), "run");
  const took = {};
  for (const c of commands) {
    restore(s);
    const start = performance.now();
    const { status } = spawnSync(c.argv[0], c.argv.slice(1), {
      cwd,
      ...(input ? { input: readFileSync(input) } : {}),
      stdio: [input ? "pipe" : "ignore", "ignore", "ignore"],
    });
    took[c.label] = (performance.now() - start) / 1000;
    if (status !== 0)
      console.warn(`  ${c.label} exited with ${status} on ${s.name}: refresh the excludes?`);
  }
  const [sh, ...args] = cooldownArgv(Math.max(...Object.values(took)));
  execFileSync(sh, args);
  return took;
}

// Node.js reports "unknown" on Arm Linux, where lscpu has the core's name
function cpuModel() {
  const model = cpus()[0].model.trim();
  if (model !== "unknown" || process.platform !== "linux") return model;
  return execFileSync("lscpu", { encoding: "utf8" }).match(/^Model name:\s*(.+)$/m)?.[1] ?? model;
}

function version(cmd) {
  return execFileSync(cmd[0], cmd.slice(1), { encoding: "utf8" })
    .trim()
    .replace(/^Version:\s*/, "");
}

function main() {
  const only = process.argv.slice(2);
  const selected = SCENARIOS.filter((s) => !only.length || only.includes(s.name));
  const oxfmtVersions = JSON.parse(readFileSync(versionsFile, "utf8"));
  const older = oxfmtVersions.slice(0, -1);
  mkdirSync(RAW, { recursive: true });

  // A single formatted file: what each tool costs before it does any work (only `reference` scenarios show it)
  let startupResults = null;
  if (selected.some((s) => s.reference)) {
    const startup = { name: "_startup" };
    const startupDir = join(corpusDir(startup), "run");
    mkdirSync(startupDir, { recursive: true });
    writeFileSync(join(startupDir, "a.ts"), "const a = 1;\n");
    const startupCommands = [...MAIN_TOOLS, ...REFERENCE_TOOLS].map((t) => ({
      label: t,
      argv: TOOLS[t].run(startup),
      runs: 20,
    }));
    console.log("Startup");
    startupResults = measure("startup", startupCommands, { cwd: startupDir, warmup: 3 });
  }

  const scenarios = [];
  for (const s of selected) {
    console.log(`Scenario: ${s.name}`);
    // `stdin`: the file goes to stdin and the result to stdout, so nothing to restore or cool down after
    const input = s.stdin ? join(corpusDir(s), "pristine", s.files[0]) : undefined;
    const argv = (t, bin) => (input ? TOOLS[t].stdin(s, bin, s.files[0]) : TOOLS[t].run(s, bin));
    const current = toolsOf(s).map((t) => ({ label: t, argv: argv(t) }));
    const delegated = countDelegated(s);
    const took = probe(s, current, input);
    const commands = [
      ...current.map((c) => ({
        ...c,
        runs: Math.max(1, Math.min(10, Math.floor(ROUND_BUDGET_SEC / took[c.label]))),
        cooldown: !input && took[c.label],
      })),
      // Compared by instructions, which neither heat nor the number of runs moves
      ...older.map((v) => ({
        label: `oxfmt@${v}`,
        argv: argv("oxfmt", BIN.oxfmtAt(v)),
        runs: OLDER_RUNS,
      })),
    ];
    const results = measure(s.name, commands, {
      cwd: join(corpusDir(s), "run"),
      prepare: !input && restoreArgv(s).map(quote).join(" "),
      input,
    });
    // Files by language, with Angular's templates apart from the other HTML
    const languages = {};
    for (const e of readdirSync(join(corpusDir(s), "pristine"), {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!e.isFile()) continue;
      const ext = e.name.endsWith(".component.html") ? "component.html" : extname(e.name).slice(1);
      languages[ext] = (languages[ext] ?? 0) + 1;
    }
    const files = Object.values(languages).reduce((a, b) => a + b, 0);
    const { name, title, note, repo, sha, reference } = s;
    const scenario = { name, title, note, repo, sha, reference };
    scenarios.push({ ...scenario, files, languages, delegated, results });
  }

  const results = {
    meta: {
      date: `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
      os: `${type()} ${release()}`,
      cpu: `${cpuModel()}, ${availableParallelism()} threads`,
      node: process.version,
      rounds: ROUNDS,
      versions: {
        prettier: pkgVersion("prettier"),
        "@prettier/plugin-oxc": pkgVersion("@prettier/plugin-oxc"),
        oxfmt: oxfmtVersions.at(-1),
        bun: version([BIN.bun(), "--version"]),
        tidy: TIDY.version,
        biome: version([BIN.biome, "--version"]),
      },
      oxfmtVersions,
    },
    startup: startupResults,
    scenarios,
  };
  writeFileSync(join(WORK, "results.json"), JSON.stringify(results, null, 2));
  console.log(`\n${render(merge([results]))}`);
}

main();
