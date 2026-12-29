/**
 * Builds the software map from the feature folders and their imports.
 * `node tools/map.ts` writes MAP.md and the copy the app shows.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, normalize, relative } from "node:path";
import { pathToFileURL } from "node:url";

export type Feature = {
  id: string;
  folder: string;
  name: string;
  zh: string;
  does: string;
  where: string;
  limit: string | null;
  lines: number;
  uses: string[];
  usedBy: string[];
  tests: string[];
};

const ROOT = join(import.meta.dirname, "..");
const CODE = /\.(ts|js|css|html|rs)$/;
const NOT_A_FEATURE = new Set(["vite.config.ts"]);
const OUTPUTS = { page: "MAP.md", data: "features/software-map/map.json" };
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

export function repositoryFiles(): string[] {
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" });
  return listed.split("\0").filter((path) => path && existsSync(join(ROOT, path))).sort();
}

export function buildMap(): { features: Feature[]; problems: string[] } {
  const files = repositoryFiles();
  const problems: string[] = [];
  const folders = files.filter((path) => basename(path) === "feature.json").map(dirname);
  const limits = JSON.parse(read("tools/limits.json")) as Record<string, number>;
  const ownerOf = (path: string) =>
    folders.filter((folder) => path.startsWith(`${folder}/`)).sort((a, b) => b.length - a.length)[0];

  const features = new Map<string, Feature>();
  for (const folder of folders) {
    const about = JSON.parse(read(`${folder}/feature.json`)) as Partial<Feature>;
    for (const key of ["name", "zh", "does", "where"] as const) if (!about[key]) problems.push(`${folder}/feature.json has no "${key}"`);
    const { name = "", zh = "", does = "", where = "", limit } = about;
    if (limit && !(limit in limits)) problems.push(`${folder}/feature.json names an unknown limit "${limit}"`);
    const shown = limit ? `${limits[limit]} ms` : null;
    features.set(folder, { id: basename(folder), folder, name, zh, does, where, limit: shown, lines: 0, uses: [], usedBy: [], tests: [] });
  }

  for (const path of files.filter((path) => CODE.test(path) && !NOT_A_FEATURE.has(path))) {
    const folder = ownerOf(path);
    if (!folder) {
      problems.push(`${path} belongs to no feature`);
      continue;
    }
    const feature = features.get(folder)!;
    const text = read(path);
    const isTest = /\.test\.ts$/.test(path);
    // A story shows a part and is not in the app.
    if (/\.stories\.ts$/.test(path)) continue;
    if (isTest || text.includes("#[cfg(test)]\nmod tests")) feature.tests.push(path);
    if (isTest) continue;
    feature.lines += text.split("#[cfg(test)]\nmod tests")[0]!.split("\n").filter((line) => line.trim()).length;
    for (const target of imports(path, text)) {
      const used = ownerOf(target);
      if (!used || used === folder) continue;
      if (used.startsWith("plugins/") && !folder.startsWith("plugins/") && !["app", "tools"].includes(folder)) problems.push(`${path} uses the plugin ${used}`);
      feature.uses.push(used);
    }
  }
  for (const feature of features.values()) {
    feature.uses = [...new Set(feature.uses)].sort();
    for (const used of feature.uses) features.get(used)!.usedBy.push(feature.folder);
  }
  return { features: [...features.values()].sort((a, b) => a.folder.localeCompare(b.folder)), problems };
}

function imports(path: string, text: string): string[] {
  const shipped = text.split("#[cfg(test)]\nmod tests")[0]!;
  if (path.endsWith(".rs")) {
    const modules = [...shipped.matchAll(/#\[path = "([^"]+)"\]\s*pub mod (\w+)/g)].map((found) => found[1]!);
    const crate = [...shipped.matchAll(/crate::(\w+)/g)].map((found) => enginePart(found[1]!));
    const engine = /\bintuo_engine\b/.test(shipped) ? ["engine/src/lib.rs"] : [];
    return [...modules.map((one) => join(dirname(path), one)), ...(path.startsWith("features/") ? crate : []), ...engine].map((one) => normalize(one));
  }
  const found = [...shipped.matchAll(/(?:from|import|@import)\s*\(?\s*"(\.[^"]+)"/g)].map((match) => match[1]!);
  return found.map((one) => relative(".", join(dirname(path), one)));
}

/** The engine file behind `crate::name`, read from the list in the engine. */
function enginePart(name: string): string {
  const list = read("engine/src/lib.rs");
  const path = new RegExp(`#\\[path = "\\.\\./\\.\\./([^"]+)"\\]\\s*pub mod ${name};`).exec(list)?.[1];
  return path ?? "engine/src/lib.rs";
}

function page(features: Feature[]): string {
  const names = (folders: string[]) => folders.map((folder) => features.find((one) => one.folder === folder)!.name).join(", ") || "nothing";
  const rows = features.map((one) => {
    const tests = one.tests.map((path) => `[${basename(path)}](${path})`).join(", ") || "none of its own";
    return `| **${one.name}**<br>${one.zh} | ${one.does} | ${one.where} | [${one.folder}](${one.folder}) | ${names(one.uses)} | ${names(one.usedBy)} | ${tests}${one.limit ? `; under ${one.limit}` : ""} |`;
  });
  return `# Software map

Made by \`node tools/map.ts\` from each folder's \`feature.json\` and the imports in the code. Don't edit it by hand.

To change something: find its row, open its folder, and check the rows in "Used by" afterwards.

| Feature | What it does | Where in the app | Code | Uses | Used by | Checked by |
|---|---|---|---|---|---|---|
${rows.join("\n")}
`;
}

export function mapProblems(write: boolean): { problems: string[]; features: Feature[] } {
  const { features, problems } = buildMap();
  if (problems.length) return { problems, features };
  const contents = { [OUTPUTS.page]: page(features), [OUTPUTS.data]: `${JSON.stringify(features.map(({ lines: _, ...one }) => one), null, 1)}\n` };
  for (const [path, content] of Object.entries(contents)) {
    if (existsSync(join(ROOT, path)) && read(path) === content) continue;
    if (write) writeFileSync(join(ROOT, path), content);
    else problems.push(`${path} is out of date: run node tools/map.ts`);
  }
  return { problems, features };
}

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const { problems, features } = mapProblems(true);
  for (const problem of problems) console.error(problem);
  if (!problems.length) console.log(`${features.length} features in MAP.md`);
  process.exitCode = problems.length ? 1 : 0;
}
