// Turns the review guides in skills/fund-document-review into a module the app can load anywhere, the
// background job on Netlify included, where the folder itself is not present. Runs by itself before
// dev, build and test. After editing a guide: npm run guides.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const FOLDER = path.join("skills", "fund-document-review");
export const OUTPUT = path.join("src", "core", "checks", "guides.generated.ts");

export function parse(file: string): { meta: Record<string, string>; text: string } {
  const m = readFileSync(file, "utf8").match(/^---\n([^]*?)\n---\n([^]*)$/);
  if (!m) throw new Error(`${file} has to start with a block of settings between two lines of "---".`);
  const meta = Object.fromEntries(m[1].split("\n").map((line) => line.split(/:\s*(.*)/s).slice(0, 2)));
  return { meta, text: m[2].trim() };
}

export function render(): string {
  const items = path.join(FOLDER, "items");
  const guides = readdirSync(items)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => {
      const { meta, text } = parse(path.join(items, f));
      for (const key of ["item", "name", "category"]) if (!meta[key]) throw new Error(`${f} has no "${key}" in its settings.`);
      return { item: meta.item, name: meta.name, category: meta.category, text };
    });
  return `// Made by scripts/build-guides.ts from skills/fund-document-review. Do not edit: change the guide and run npm run guides.
export const METHOD = ${JSON.stringify(parse(path.join(FOLDER, "SKILL.md")).text)};

export const GUIDES = ${JSON.stringify(guides, null, 2)};
`;
}

if (process.argv[1]?.endsWith("build-guides.ts")) writeFileSync(OUTPUT, render());
