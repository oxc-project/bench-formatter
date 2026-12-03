// Renders results as Markdown: `WORK/results.json`, or those of several runs (one per CI job).
//
//   node report.mjs [results.json...]           # print
//   node report.mjs --write [results.json...]   # replace the results section of README.md
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MAIN_TOOLS, REFERENCE_TOOLS, ROOT, SCENARIOS, TOOLS, WORK } from "./config.mjs";

const name = (t) => TOOLS[t]?.name ?? t;

const time = (s) =>
  s < 0.01
    ? `${(s * 1e3).toFixed(1)} ms`
    : s < 1
      ? `${(s * 1e3).toFixed(0)} ms`
      : `${s.toFixed(2)} s`;
const mb = (b) => `${(b / 2 ** 20).toFixed(0)} MB`;
const warn = (r) => (r.failures ? " ⚠️" : "");
const cell = (r, f) => (r ? `${f(r)}${warn(r)}` : "-");
const row = (cells) => `| ${cells.join(" | ")} |`;
// The first `left` columns are text, the others numbers
const table = (head, rows, left = 1) =>
  [row(head), row(head.map((_, i) => (i < left ? "---" : "---:"))), ...rows.map(row)].join("\n");
// One row per scenario, one column per tool
const byTool = (scenarios, tools, f) =>
  table(
    ["Scenario", ...tools.map(name)],
    scenarios.map((s) => [s.title, ...tools.map((t) => cell(s.results[t], f))]),
  );
// With σ relative to the median, where there are 2 runs or more
// What each tool starts, which its startup mostly comes down to
const RUNS_AS = {
  prettier: "Node.js",
  "prettier+oxc": "Node.js, with a native addon (the parser)",
  oxfmt: "Node.js, with a native addon",
  bun: "Native binary",
  tidy: "Native binary",
  biome: "Node.js launcher, then the native binary",
};
// σ relative to the median, where there are 2 runs or more
const pm = ({ median, stddev }) => {
  if (stddev == null) return "";
  const p = (stddev / median) * 100;
  return ` ±${p < 1 ? p.toFixed(1) : p.toFixed(0)}%`;
};
const wall = (x) => `${time(x.wall.median)}${pm(x.wall)}`;

// In `SCENARIOS` order; each scenario keeps the startup of its own run (runner)
export function merge(runs) {
  const order = (s) => SCENARIOS.findIndex((x) => x.name === s.name);
  const scenarios = runs
    .flatMap((r) => r.scenarios.map((s) => ({ ...s, startup: r.startup })))
    .sort((a, b) => order(a) - order(b));
  const cpu = [...new Set(runs.map((r) => r.meta.cpu))].join(" / ");
  return { meta: { ...runs[0].meta, cpu }, scenarios };
}

export function render({ meta, scenarios }) {
  const out = [];
  const v = meta.versions;
  out.push(
    `${meta.date} · ${meta.cpu} · ${meta.os} · Node.js ${meta.node}`,
    "",
    `Prettier ${v.prettier} (plugin-oxc ${v["@prettier/plugin-oxc"]}) · oxfmt ${v.oxfmt} · bun ${v.bun} · tidy ${v.tidy} · Biome ${v.biome}`,
    "",
    "Times are medians of every run (each tool formats a fresh copy in place), ± their standard deviation. ⚠️: some runs exited with an error.",
  );

  out.push("", "### oxfmt vs Prettier", "", "Time:", "");
  out.push(
    table(
      [
        "Scenario",
        "Files",
        ...MAIN_TOOLS.map(name),
        "oxfmt vs Prettier",
        "Files oxfmt sent to Prettier",
      ],
      scenarios.map((s) => {
        const r = s.results;
        return [
          s.title,
          s.files.toLocaleString("en-US"),
          ...MAIN_TOOLS.map((t) => cell(r[t], wall)),
          r.prettier && r.oxfmt
            ? `${(r.prettier.wall.median / r.oxfmt.wall.median).toFixed(1)}x faster`
            : "-",
          String(s.delegated),
        ];
      }),
    ),
  );
  out.push("", "Peak memory (RSS):", "");
  out.push(byTool(scenarios, MAIN_TOOLS, (x) => mb(x.rss)));

  // Where every tool formats every file natively, the gap splits into startup and work.
  // Only oxfmt's startup (Node.js) is large enough to matter
  const ref = scenarios.filter((s) => s.reference);
  if (ref.length) {
    out.push("", "### For reference: bun fmt, tidy and Biome", "");
    out.push(
      "Time (oxfmt − startup: minus its time on a single, already formatted file, on the same runner):",
      "",
    );
    out.push(
      table(
        ["Scenario", "oxfmt", "oxfmt − startup", ...REFERENCE_TOOLS.map(name)],
        ref.map((s) => {
          const r = s.results;
          const work = (x) => time(Math.max(0, x.wall.median - s.startup.oxfmt.wall.median));
          return [
            s.title,
            cell(r.oxfmt, wall),
            cell(r.oxfmt, work),
            ...REFERENCE_TOOLS.map((t) => cell(r[t], wall)),
          ];
        }),
      ),
    );
    out.push("", "Startup:", "");
    out.push(
      table(
        ["Tool", "Runs as", "Time", "Peak memory (RSS)"],
        Object.entries(ref[0].startup).map(([t, x]) => [
          name(t),
          RUNS_AS[t] ?? "-",
          cell(x, wall),
          mb(x.rss),
        ]),
        2,
      ),
    );
  }

  // Instructions do not depend on heat or clock speed, so they show small changes that times hide
  const versions = meta.oxfmtVersions;
  const label = (ver) => (ver === versions.at(-1) ? "oxfmt" : `oxfmt@${ver}`);
  const instr = scenarios.every((s) =>
    versions.every((ver) => s.results[label(ver)]?.instructions),
  );
  out.push("", "### oxfmt releases", "");
  out.push(
    instr
      ? "Instructions executed (median ± σ, then the change from the release before):"
      : "User time (median ± σ, then the change from the release before; instructions not available here):",
    "",
  );
  out.push(
    table(
      ["Scenario", ...versions],
      scenarios.map((s) => {
        const vals = versions
          .map((ver) => s.results[label(ver)])
          .map((r) => r && (instr ? r.instructions : r.user));
        return [
          s.title,
          ...vals.map((x, i) => {
            if (!x) return "-";
            const shown = `${instr ? `${(x.median / 1e9).toFixed(2)} G` : time(x.median)}${pm(x)}`;
            const prev = vals[i - 1]?.median;
            if (!prev) return shown;
            const change = ((x.median - prev) / prev) * 100;
            return `${shown} (${change >= 0 ? "+" : ""}${change.toFixed(1)}%)`;
          }),
        ];
      }),
    ),
  );
  return out.join("\n");
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const files = args.filter((a) => a !== "--write");
  const runs = (files.length ? files : [join(WORK, "results.json")]).map((f) =>
    JSON.parse(readFileSync(f, "utf8")),
  );
  const md = render(merge(runs));
  if (!args.includes("--write")) {
    console.log(md);
  } else {
    const file = join(ROOT, "README.md");
    const [start, end] = ["<!-- BENCHMARK_RESULTS_START -->", "<!-- BENCHMARK_RESULTS_END -->"];
    const readme = readFileSync(file, "utf8");
    const [i, j] = [readme.indexOf(start), readme.indexOf(end)];
    if (i < 0 || j < 0) throw new Error("README.md: results markers not found");
    writeFileSync(file, `${readme.slice(0, i + start.length)}\n\n${md}\n\n${readme.slice(j)}`);
    console.log("README.md updated");
  }
}
