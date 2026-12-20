// The invented sample documents shipped with the app (no real fund text).
export const SAMPLES = [
  {
    name: "lanternfield-subscription-agreement",
    title: "Lanternfield Growth Partners II: Subscription Agreement",
    role: "dev",
    blurb: "24 planted problems. The checks were written against this one.",
  },
  {
    name: "kestrel-bay-subscription-booklet",
    title: "Kestrel Bay Infrastructure Fund I: Subscription Booklet",
    role: "holdout",
    blurb: "18 planted problems in a different drafting style, kept aside to test the checks honestly.",
  },
  {
    name: "kestrel-bay-subscription-booklet-v2",
    title: "Kestrel Bay Infrastructure Fund I: Subscription Booklet, revised (round 2)",
    role: "round 2",
    blurb:
      "The fund's revised booklet after checklist C-1. Use it with the closed-loop demo: some items were fixed, some were not, and one new error came in.",
  },
] as const;
export const isSample = (n: string) => SAMPLES.some((s) => s.name === n);
