# Check packs

A pack is the set of deterministic checks for one kind of contract. The `core` pack runs on every
document; other packs run when `applies(doc)` returns true (usually based on `doc.docType`).

## Adding a pack (example: side letters)

1. Create `packs/side-letter/` with one file per group of checks. A check is a `CheckDef`
   (see `../util.ts`): an id, a name, a plain-English description, the finding categories it can
   produce, and `run({ doc })`, which returns findings built with `makeIssue`. Every finding must
   quote the document; `makeIssue` drops evidence whose quote is not found.
2. Add `packs/side-letter/index.ts` exporting a `PackDef` with `applies: (doc) => doc.docType === "side-letter"`.
3. List the pack in `../registry.ts`.
4. Add a sample document with planted problems and an answer key in `samples/ground-truth/`, then
   run `npm run eval` to measure it.

Checks must be deterministic (same document, same findings) and must not call the network. Work
that needs reading for meaning belongs in the AI layer.
