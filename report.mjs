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
const n = (x) => x.toLocaleString("en-US");
const mb = (b) => `${(b / 2 ** 20).toFixed(0)} MB`;
const warn = (r) => (r.failures ? " ⚠️" : "");
const cell = (r, f) => (r ? `${f(r)}${warn(r)}` : "-");
const row = (cells) => `| ${cells.join(" | ")} |`;
// `align`: one letter per column, `l` for text; the columns past it are numbers
const table = (head, rows, align = "l") => {
  const sep = head.map((_, i) => (align[i] === "l" ? "---" : "---:"));
  return [row(head), row(sep), ...rows.map(row)].join("\n");
};
// One row per scenario, one column per tool
const byTool = (scenarios, tools, f) =>
  table(
    ["Scenario", ...tools.map(name)],
    scenarios.map((s) => [s.title, ...tools.map((t) => cell(s.results[t], f))]),
  );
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
    .flatMap((r) => r.scenarios.map((s) => ({ ...s, startup: r.startup, cpu: r.meta.cpu })))
    .sort((a, b) => order(a) - order(b));
  // Runners of separate jobs may have different CPUs: then, which ran where
  const byCpu = Map.groupBy(scenarios, (s) => s.cpu);
  const cpu = [...byCpu]
    .map(([c, ss]) => (byCpu.size > 1 ? `${c} (${ss.map((s) => s.name).join(", ")})` : c))
    .join(" / ");
  // When the last job finished
  const date = runs
    .map((r) => r.meta.date)
    .sort()
    .at(-1);
  return { meta: { ...runs[0].meta, date, cpu }, scenarios };
}

export function render({ meta, scenarios }) {
  const out = [];
  const v = meta.versions;
  out.push(
    `${meta.date} · ${meta.cpu} · ${meta.os} · Node.js ${meta.node}`,
    "",
    `Prettier ${v.prettier} (plugin-oxc ${v["@prettier/plugin-oxc"]}) · Oxfmt ${v.oxfmt} · bun ${v.bun} · tidy ${v.tidy} · Biome ${v.biome}`,
    "",
    "Times are medians of every run (each tool formats a fresh copy in place), ± their standard deviation. ⚠️: some runs exited with an error.",
  );

  out.push("", "### Scenarios", "");
  out.push(
    table(
      ["Scenario", "Files from", "Files", "Languages", "Sent to Prettier", "Notes"],
      scenarios.map((s) => {
        // The 4 most common, then the rest
        const langs = Object.entries(s.languages).sort((a, b) => b[1] - a[1]);
        const shown = langs.slice(0, 4).map(([ext, c]) => `${ext} ${n(c)}`);
        if (langs.length > 4) shown.push(`${langs.length - 4} more`);
        const at = `[${s.repo}@${s.sha.slice(0, 7)}](https://github.com/${s.repo}/tree/${s.sha})`;
        return [
          s.title,
          at,
          n(langs.reduce((a, [, c]) => a + c, 0)),
          shown.join(" · "),
          n(s.delegated),
          s.note ?? "",
        ];
      }),
      "llrlrl",
    ),
  );

  out.push("", "### Oxfmt and Prettier", "", "Time:", "");
  out.push(
    table(
      ["Scenario", ...MAIN_TOOLS.map(name), "Oxfmt speedup"],
      scenarios.map((s) => {
        const r = s.results;
        return [
          s.title,
          ...MAIN_TOOLS.map((t) => cell(r[t], wall)),
          r.prettier && r.oxfmt
            ? `${(r.prettier.wall.median / r.oxfmt.wall.median).toFixed(1)}x`
            : "-",
        ];
      }),
    ),
  );
  out.push("", "Peak memory (RSS):", "");
  out.push(byTool(scenarios, MAIN_TOOLS, (x) => mb(x.rss)));

  // Where every tool formats every file natively, the gap splits into startup and work.
  // Only Oxfmt's startup (Node.js) is large enough to matter
  const ref = scenarios.filter((s) => s.reference);
  if (ref.length) {
    out.push("", "### For reference: bun fmt, tidy and Biome", "");
    out.push(
      "Time (Oxfmt − startup: minus its time on a single, already formatted file, on the same runner; ≈ 0: within ±):",
      "",
    );
    out.push(
      table(
        ["Scenario", name("oxfmt"), `${name("oxfmt")} − startup`, ...REFERENCE_TOOLS.map(name)],
        ref.map((s) => {
          const r = s.results;
          const work = (x) => {
            const d = x.wall.median - s.startup.oxfmt.wall.median;
            return d <= (x.wall.stddev ?? 0) ? "≈ 0" : time(d);
          };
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
        "ll",
      ),
    );
  }

  // Instructions do not depend on heat or clock speed, so they show small changes that times hide
  const versions = meta.oxfmtVersions;
  const label = (ver) => (ver === versions.at(-1) ? "oxfmt" : `oxfmt@${ver}`);
  const instr = scenarios.every((s) =>
    versions.every((ver) => s.results[label(ver)]?.instructions),
  );
  out.push("", "### Oxfmt releases", "");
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
  out.push(
    "",
    "± is the standard deviation between runs. Changes smaller than a few ± are noise: about 0% on large corpora Oxfmt formats in Rust, " +
      "1 to 2% on small ones (Node.js's startup), and up to 5% where Oxfmt hands files to Prettier.",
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
