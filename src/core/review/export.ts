// Turns an approved checklist into what the reviewer sends to the fund: an email draft and a printable
// page. The app never sends anything itself; sending is a human step, recorded with "Mark as sent".
import type { FundChecklist, Review } from "../types";
import { GROUP_TITLE, fundAction, groupedItems } from "./workflow";

// "2.2" -> "Section 2.2"; "Annex A / Part B" stays as written.
export function where(sectionId: string | null): string {
  if (!sectionId) return "Text";
  return /^\d/.test(sectionId) ? `Section ${sectionId}` : sectionId;
}

export function checklistEmail(review: Review, c: FundChecklist): { subject: string; body: string } {
  const doc = review.result.doc;
  const groups = groupedItems(review, c.issueIds);
  const total = c.issueIds.length;
  const s1 = groups.flatMap((g) => g.issues).filter((i) => i.severity === "S1").length;
  const subject = `${doc.name}: ${total} item${total === 1 ? "" : "s"} to complete before digitization (checklist C-${c.number})`;
  const lines: string[] = ["Dear Fund team,", ""];
  lines.push(
    `Thank you for sending ${doc.name}. Before we digitize it, we need the ${total} item${total === 1 ? "" : "s"} below added, clarified or corrected.${s1 ? ` ${s1} of them block digitization (marked S1).` : ""} Please reply item by item, or send a revised document and tell us which items it covers.`,
    "",
  );
  let n = 0;
  for (const g of groups) {
    lines.push(GROUP_TITLE[g.group].toUpperCase());
    for (const i of g.issues) {
      n++;
      lines.push(`[ ] ${n}. ${i.title} [${i.severity}${i.severity === "S1" ? ", blocks digitization" : ""}]`);
      for (const e of i.evidence) lines.push(`      ${where(e.sectionId)}: "${e.quote}"`);
      lines.push(`      What we need: ${fundAction(i)}`);
    }
    lines.push("");
  }
  lines.push(
    "We have not changed your document. Your answers will be recorded against each item.",
    "",
    "Kind regards,",
    c.approvedBy ?? c.createdBy,
  );
  lines.push("", `Reference: review ${review.id.slice(0, 8)} / checklist C-${c.number}`);
  return { subject, body: lines.join("\n") };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

// A standalone page the reviewer can print or save as PDF.
export function checklistHtml(review: Review, c: FundChecklist): string {
  const { subject } = checklistEmail(review, c);
  let n = 0;
  const sections = groupedItems(review, c.issueIds)
    .map(
      (g) =>
        `<h2>${esc(GROUP_TITLE[g.group])}</h2><table><thead><tr><th></th><th>#</th><th>Item</th><th>Where</th><th>What we need</th><th>Status</th></tr></thead><tbody>${g.issues
          .map((i) => {
            n++;
            const r = c.responses[i.id];
            const quotes = i.evidence.map((e) => `<div><b>${esc(where(e.sectionId))}</b>: &ldquo;${esc(e.quote)}&rdquo;</div>`).join("");
            return `<tr><td class=box>${r ? "&#9745;" : "&#9744;"}</td><td>${n}</td><td><span class="sev ${i.severity}">${i.severity}</span> ${esc(i.title)}</td><td class=q>${quotes}</td><td>${esc(fundAction(i))}</td><td>${r ? (r.outcome === "resolved" ? "Resolved" : "No change needed") + `<div class=small>${esc(r.note)}</div>` : "Open"}</td></tr>`;
          })
          .join("")}</tbody></table>`,
    )
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(subject)}</title><style>
body{font:13px/1.45 system-ui,sans-serif;color:#1d2330;margin:28px}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:22px 0 6px;text-transform:uppercase;letter-spacing:.04em}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccd2db;padding:6px;vertical-align:top;text-align:left}th{background:#f3f5f8;font-size:11px}
.box{font-size:16px;width:20px}.q{font-family:Georgia,serif;font-size:12px;max-width:300px}.small{font-size:11px;color:#555}
.sev{font-weight:700;padding:0 5px;border-radius:8px}.S1{background:#fdecea;color:#b42318}.S2{background:#fdf3e2;color:#a15c07}.S3{background:#eaf0f7;color:#3d5a80}
.meta{color:#5d6677}@media print{button{display:none}}</style></head><body>
<button onclick="print()">Print or save as PDF</button>
<h1>Checklist C-${c.number}: ${esc(review.result.doc.name)}</h1>
<div class=meta>${c.issueIds.length} item(s) to add, clarify or correct before digitization. Status: ${c.status}. Approved by ${esc(c.approvedBy ?? "-")}${c.sentAt ? `, sent ${esc(new Date(c.sentAt).toUTCString())}` : ""}. S1 = blocks digitization, S2 = can proceed with conditions, S3 = note.</div>
${sections}
<p class=meta>Reference: review ${esc(review.id.slice(0, 8))} / checklist C-${c.number}. We have not changed your document.</p>
</body></html>`;
}
