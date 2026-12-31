/**
 * The gate before each commit. Checks what changed since the last commit:
 * `node tools/check.ts`, or everything with `--all`. `--no-speed` leaves out
 * the times, for a machine that others use too.
 *
 * INTUO_WORDS: a file outside the repository with words that must not appear.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { mapProblems, repositoryFiles } from "./map.ts";
import { ruleProblems } from "./rules.ts";
import { themeProblems } from "./theme.ts";

const ROOT = join(import.meta.dirname, "..");
const all = process.argv.includes("--all");
const speed = !process.argv.includes("--no-speed");
const limits = JSON.parse(readFileSync(join(ROOT, "tools/limits.json"), "utf8")) as Record<string, number>;
const files = repositoryFiles();
const git = (...args: string[]) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const hasCommit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT }).status === 0;
const changed = all || !hasCommit ? files : [...git("diff", "--name-only", "HEAD"), ...git("ls-files", "--others", "--exclude-standard")];
const touches = (pattern: RegExp) => changed.some((path) => pattern.test(path));

const SECRETS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(sk|pk|rk)[-_](live|test|ant|proj)?[-_]?[A-Za-z0-9]{20,}/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b(api[_-]?key|token|secret|password)\b["']?\s*[:=]\s*["'][^"']{12,}["']/i,
];

function wordsAndSecrets(): string[] {
  const list = process.env.INTUO_WORDS ?? join(homedir(), ".config/intuo/words.txt");
  const words = existsSync(list) ? readFileSync(list, "utf8").split("\n").map((word) => word.trim()).filter(Boolean) : [];
  if (!words.length) console.log(`note  no word list at ${list}, only secrets are checked`);
  const patterns = words.map((word) => new RegExp(`(?<![A-Za-z])${word.replace(/[^\w\s]/g, "\\$&")}(?![A-Za-z])`, "i"));
  const problems: string[] = [];
  for (const path of files) {
    if (/\.(png|icns|woff2|lock)$|package-lock\.json$/.test(path)) continue;
    const text = `${path}\n${readFileSync(join(ROOT, path), "utf8")}`;
    if (patterns.some((pattern) => pattern.test(text))) problems.push(`${path} holds a word from the private list`);
    if (SECRETS.some((pattern) => pattern.test(text))) problems.push(`${path} may hold a secret`);
  }
  return problems;
}

function mapAndSize(): string[] {
  const { problems, features } = mapProblems(false);
  const lines = features.filter((one) => one.folder !== "tools" && !one.folder.startsWith("plugins/")).reduce((sum, one) => sum + one.lines, 0);
  console.log(`      core ${lines} of ${limits.coreLines} lines`);
  if (lines > limits.coreLines!) problems.push(`the core has ${lines} lines, over ${limits.coreLines}`);
  return problems;
}

let failed = false;
function step(name: string, wanted: boolean, run: () => string[]): void {
  if (!wanted) return console.log(`skip  ${name}`);
  const start = performance.now();
  const problems = run();
  failed ||= problems.length > 0;
  console.log(`${problems.length ? "FAIL" : "ok  "}  ${name}, ${((performance.now() - start) / 1000).toFixed(1)} s`);
  for (const problem of problems) console.error(problem);
}

function command(program: string, ...args: string[]): string[] {
  const { status, stdout, stderr, error } = spawnSync(program, args, { cwd: ROOT, encoding: "utf8" });
  if (error) return [error.message];
  return status === 0 ? [] : [`${stdout}\n${stderr}`.trim()];
}

/** Tests of the features that changed and of those that use them. */
function pageTests(): string[] {
  const { features } = mapProblems(false);
  const reached = new Set(features.filter((one) => changed.some((path) => path.startsWith(`${one.folder}/`))).map((one) => one.folder));
  for (const folder of reached) for (const user of features.find((one) => one.folder === folder)!.usedBy) reached.add(user);
  const everything = all || ["tools", "engine", "features/engine-link"].some((folder) => reached.has(folder));
  return features.filter((one) => everything || reached.has(one.folder)).flatMap((one) => one.tests.filter((path) => path.endsWith(".ts")));
}

const rust = touches(/\.rs$|Cargo\.(toml|lock)$/);
const page = touches(/\.(ts|js|css|html)$|package(-lock)?\.json$/);

step("words and secrets", true, wordsAndSecrets);
step("software map and size", true, mapAndSize);
step("styles as in DESIGN.md", true, () => themeProblems(false));
step("design rules", true, () => ruleProblems());
step("types", page, () => command("npx", "tsc"));
step("Rust format", rust, () => command("cargo", "fmt", "--check"));
step("Rust hints", rust, () => command("cargo", "clippy", "-q", "-p", "intuo-engine", "--all-targets", "--", "-D", "warnings"));
step("engine tests", rust, () => command("cargo", "test", "-q", "-p", "intuo-engine"));
for (const target of ["aarch64-apple-ios", "aarch64-linux-android"]) {
  step(`engine for ${target}`, rust, () => command("cargo", "check", "-q", "-p", "intuo-engine", "--lib", "--target", target));
}
const tests = page || rust ? pageTests() : [];
if (!failed && (page || rust)) {
  step("build the page", true, () => command("npx", "vite", "build", "app/ui", "--config", "vite.config.ts", "--mode", "measure"));
  step("build the engine", true, () => command("cargo", "build", "-q", "--release", "-p", "intuo-engine", "--bins"));
  step(`${tests.length} page test files`, tests.length > 0, () => command("node", "--test", "--test-timeout=120000", "--test-reporter=dot", ...tests));
  // The app needs the page that was just built, and most of it exists only on a Mac.
  const app = rust && process.platform === "darwin";
  step("app hints", app, () => command("cargo", "clippy", "-q", "-p", "intuo-app", "--all-targets", "--", "-D", "warnings"));
  step("app tests", app, () => command("cargo", "test", "-q", "-p", "intuo-app"));
  step("search speed", rust && speed, () => command("target/release/bench"));
  step("typing and opening speed", speed, () => command("node", "tools/speed.ts"));
}
process.exitCode = failed ? 1 : 0;
