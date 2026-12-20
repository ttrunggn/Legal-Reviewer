// The packs of deterministic checks. Each pack is a folder under ./packs with an index.ts that
// exports a PackDef: which documents it applies to, and its checks. To add a contract type (for
// example side letters), add a folder and list its pack here. See ./packs/README.md.
import type { DocModel } from "../types";
import { corePack } from "./packs/core";
import { subscriptionPack } from "./packs/subscription";
import type { PackDef } from "./util";

export const PACKS: PackDef[] = [corePack, subscriptionPack];

export function packsFor(doc: DocModel): PackDef[] {
  return PACKS.filter((p) => p.applies(doc));
}
