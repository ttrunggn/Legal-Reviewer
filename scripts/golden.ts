// Scores the rule checks on a set of cases (one passage each, with the right answer), outside the app:
//   npm run golden -- path/to/cases.json            every miss and false alarm, to fix the rules with
//   npm run golden -- path/to/cases.json --totals   totals only, for cases that must stay unseen
// A case from a whole document is read in that document when it is given: --doc "words of its name=path".
// A case is found when a finding quotes the same words, or the same paragraph under the same item of the
// 26-item list. A person still has to read the borderline ones, which are marked "?".
//
// With the AI layer, using the same prompt, model and settings as the app (needs a key):
//   npm run golden -- cases.json --ai 3 --save folder [--doc ...]     three readings of every document
//   npm run golden -- cases.json --ai 3 --dry                         how many readings, nothing is called
// Every reading is kept in the folder, so starting again after a stop pays only for what is missing. The
// table shows each problem and look-alike in each run, for every severity.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { detectFormat } from "@core/parse/extract";
import { parseFile } from "@server/analyze";
import { aiModel, isAiLive, readingKey, runAiChecks } from "@server/ai";
import { renderDocument } from "@core/checks/ai-layer";
import { runRuleChecks } from "@core/checks/engine";
import { buildDocModel } from "@core/parse/structure";
import { itemOf } from "@core/signoff/items";
import type { DocModel, Issue } from "@core/types";

interface Case {
  id: string;
  item: string;
  source: { kind: string; document: string; where?: string };
  context: string[];
  quotes: string[];
  expected: "problem" | "no problem";
  severity: "S1" | "S2" | "S3" | null;
  answer: string;
  note_ok?: boolean; // no problem, and a note (S3) about it is fine
}
const plain = (s: string) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

const whole: { name: string; doc: DocModel }[] = [];

interface Read {
  doc: DocModel;
  inside: boolean; // the case was read in its whole document
  issues: Issue[]; // by the rules
}

function read(c: Case): Read {
  const from = whole.find((w) => c.source?.document.includes(w.name))?.doc;
  // Take the whole document only when it holds every quote of the case.
  const text = from && plain(from.paragraphs.map((p) => p.text).join(" "));
  const inside = !!text && c.quotes.every((q) => text.includes(plain(q)) || q.startsWith("[passage omitted"));
  const doc = inside ? { ...from! } : passage(c);
  // "form used in November 2020": the law of that day counts, not today's.
  const used = c.source?.where?.match(/used in ([A-Z][a-z]+ \d{4})/)?.[1];
  if (used) doc.uploadedAt = new Date(`${used} 1 UTC`).toISOString();
  return { doc, inside, issues: runRuleChecks(doc).issues };
}

// sure = this case, as far as words can tell; maybe = close by, for a person to read.
function judge(c: Case, { doc, inside }: Read, issues: Issue[]) {
  const quotes = c.quotes.map(plain);
  const paras = new Set(doc.paragraphs.filter((p) => quotes.some((q) => plain(p.text).includes(q))).map((p) => p.idx));
  // A short quote such as "promptly" stands in many paragraphs of a whole document: it has to be the right one.
  const onWords = (i: Issue) =>
    i.evidence.some(
      (e) => (!inside || paras.has(e.paraIdx)) && quotes.some((q) => q.includes(plain(e.quote)) || plain(e.quote).includes(q)),
    );
  const onPara = (i: Issue) => i.evidence.some((e) => paras.has(e.paraIdx));
  // The AI layer names a category and not an item, so its words decide.
  const same = issues.filter((i) => i.layer === "ai" || itemOf(i) === c.item);
  const hidden = c.quotes.some((q) => q.startsWith("[passage omitted")); // text aimed at AI is not repeated in the set
  const sure = same.filter((i) =>
    i.layer === "ai" ? onWords(i) && !i.needsReview : hidden || onWords(i) || (!inside && onPara(i)) || c.item === "A1",
  );
  const maybe = [...same.filter(onPara), ...issues.filter((i) => onWords(i) && itemOf(i) !== "A1")].filter((i) => !sure.includes(i));
  return { sure, maybe };
}

function passage(c: Case): DocModel {
  const doc = buildDocModel(c.id, `${c.id}.docx`, "docx", c.context.map((x) => x.trim()).filter(Boolean));
  if (doc.docType === "generic") doc.docType = "subscription-agreement"; // a passage does not say what it is from
  return doc;
}

const mark = (list: Issue[], maybe: Issue[], severity: string | null) =>
  list.length > 0
    ? severity && Math.min(...list.map((i) => Number(i.severity[1]))) > Number(severity[1])
      ? "low"
      : "yes"
    : maybe.length > 0
      ? "?"
      : "-";

// The whole app on every case: the rules, then the AI layer, `runs` times.
async function withAi(cases: Case[], runs: number, folder: string, dry: boolean, totals: boolean) {
  const reads = cases.map((c) => ({ c, r: read(c), out: [] as { issues: Issue[]; error?: string }[] }));
  // Cases from one document share its reading, as in the app.
  const docs = new Map(reads.map(({ r }) => [readingKey(r.doc), r]));
  const chars = [...docs.values()].reduce((n, r) => n + renderDocument(r.doc).length, 0);
  console.log(
    `${docs.size} documents and passages, ${docs.size * runs} readings, about ${Math.round((chars * runs) / 4000)},000 tokens of text plus the instructions. Model: ${aiModel()}.`,
  );
  if (dry) return;
  if (!isAiLive()) throw new Error("No live model: set its key in the environment first. Never put a key in the code or in a chat.");
  await mkdir(folder, { recursive: true });
  let [paid, tokensIn, tokensOut] = [0, 0, 0];
  for (let run = 1; run <= runs; run++) {
    const done = new Map<string, { issues: Issue[]; error?: string }>();
    const queue = [...docs];
    const work = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [key, r] = next;
        const kept = path.join(folder, `${key}-run${run}.json`);
        let result: { issues: Issue[]; error?: string } | undefined = existsSync(kept)
          ? JSON.parse(await readFile(kept, "utf8"))
          : undefined;
        if (!result) {
          const { issues, info } = await runAiChecks(r.doc, r.issues);
          paid++;
          tokensIn += info.tokens?.input ?? 0;
          tokensOut += info.tokens?.output ?? 0;
          result = { issues, ...(info.status === "ok" ? {} : { error: info.message ?? info.status }) };
          if (!result.error) await writeFile(kept, JSON.stringify({ ...result, model: info.model, tokens: info.tokens })); // a failed one is tried again next time
        }
        done.set(key, result);
      }
    };
    await Promise.all([work(), work(), work()]);
    for (const x of reads) x.out.push(done.get(readingKey(x.r.doc))!);
  }
  const failed = reads.filter((x) => x.out.some((o) => o.error));
  const rows = reads.map(({ c, r, out }) => {
    const rules = judge(c, r, r.issues);
    const each = out.map((o) => {
      if (o.error) return "failed";
      const all = judge(c, r, [...r.issues, ...o.issues]);
      const alarm = all.sure.filter((i) => !(c.note_ok && i.severity === "S3"));
      return mark(c.expected === "problem" ? all.sure : alarm, c.expected === "problem" ? all.maybe : [], c.severity);
    });
    return { c, rules: mark(rules.sure, rules.maybe, c.severity), each };
  });
  if (!totals) {
    console.log(["case", "severity", "rules only", ...each1(runs)].join("\t"));
    for (const x of rows) console.log([x.c.id, x.c.severity ?? "look-alike", x.rules, ...x.each].join("\t"));
  }
  const found = (v: string) => v === "yes" || v === "low";
  for (const s of ["S1", "S2", "S3"]) {
    const of = rows.filter((x) => x.c.expected === "problem" && x.c.severity === s);
    if (of.length === 0) continue;
    const per = Array.from({ length: runs }, (_, k) => of.filter((x) => found(x.each[k])).length);
    console.log(
      `${s}: rules alone ${of.filter((x) => found(x.rules)).length} of ${of.length}; with the AI ${per.join(" / ")}; in every run ${of.filter((x) => x.each.every(found)).length}; to read by hand ${of.filter((x) => x.each.includes("?")).length}`,
    );
  }
  const low = rows.filter((x) => x.c.expected === "problem" && x.each.includes("low"));
  console.log(
    `Found but rated lower than the answer in at least one run: ${low.length} (${low.filter((x) => x.c.severity === "S1").length} of them blocking)${totals || !low.length ? "" : `: ${low.map((x) => x.c.id).join(", ")}`}`,
  );
  const clean = rows.filter((x) => x.c.expected === "no problem");
  console.log(
    `Look-alikes reported, of ${clean.length}: ${Array.from({ length: runs }, (_, k) => clean.filter((x) => found(x.each[k])).length).join(" / ")}`,
  );
  if (failed.length > 0)
    console.log(
      `${failed.length} cases have a run that failed (${failed[0].out.find((o) => o.error)?.error}). Start again to read only those.`,
    );
  console.log(`${paid} readings paid for this time, ${tokensIn} tokens in and ${tokensOut} out. Readings are kept in ${folder}.`);
}
const each1 = (runs: number) => Array.from({ length: runs }, (_, i) => `run ${i + 1}`);

async function main() {
  const [file, ...rest] = process.argv.slice(2);
  if (!file) throw new Error("Give the path of a cases.json file.");
  const flag = rest.find((x) => x === "--totals");
  const given = rest.flatMap((x, i) => (x === "--doc" && rest[i + 1] ? [rest[i + 1].split("=") as [string, string]] : []));
  const samples: [string, string][] = [
    ["Kestrel Bay", "samples/kestrel-bay-subscription-booklet.docx"],
    ["Lanternfield", "samples/lanternfield-subscription-agreement.docx"],
  ];
  for (const [name, at] of [...given, ...samples])
    whole.push({ name, doc: await parseFile(await readFile(at), path.basename(at), detectFormat(at)!) });
  const { cases } = JSON.parse(await readFile(file, "utf8")) as { cases: Case[] };
  const at = (name: string) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
  if (rest.includes("--ai")) return withAi(cases, Number(at("--ai")) || 3, at("--save") ?? "golden-ai", rest.includes("--dry"), !!flag);
  const tally: Record<string, { found: number; maybe: number; total: number }> = {};
  let [alarms, blocking, clean] = [0, 0, 0];
  const low: string[] = [];
  for (const c of cases) {
    const r = read(c);
    const { sure, maybe } = judge(c, r, r.issues);
    const alarm = sure.filter((i) => !(c.note_ok && i.severity === "S3"));
    const say = (mark: string, list: Issue[]) => {
      if (flag !== "--totals")
        console.log(
          `${mark} ${c.id} ${c.severity ?? ""} ${c.answer.slice(0, 110)}${list.map((i) => `\n      ${i.severity} ${i.ruleId}: ${i.title}`).join("")}`,
        );
    };
    if (c.expected === "problem") {
      const t = (tally[c.severity!] ??= { found: 0, maybe: 0, total: 0 });
      t.total++;
      if (sure.length > 0) {
        t.found++;
        // Found, and rated below what a miss costs: a blocking problem that leaves the gate open.
        const best = Math.min(...sure.map((i) => Number(i.severity[1])));
        if (best > Number(c.severity![1])) {
          low.push(`${c.id} (${c.severity} rated S${best})`);
          say("v rated low ", sure);
        }
      } else if (maybe.length > 0) {
        t.maybe++;
        say("? borderline", maybe);
      } else say("- missed    ", []);
    } else {
      clean++;
      if (alarm.length > 0) {
        alarms++;
        if (alarm.some((i) => i.severity === "S1")) blocking++;
        say("! false     ", alarm);
      }
    }
  }
  for (const s of ["S1", "S2", "S3"])
    if (tally[s]) console.log(`${s}: ${tally[s].found} of ${tally[s].total} found, ${tally[s].maybe} borderline`);
  console.log(
    `Found but rated lower than the answer: ${low.length}${low.length && flag !== "--totals" ? `: ${low.join(", ")}` : ` (${low.filter((x) => x.includes("(S1")).length} of them blocking)`}`,
  );
  console.log(`Look-alikes: ${alarms} of ${clean} reported, ${blocking} of them as blocking.`);
}
main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
