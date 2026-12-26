// Who opened a sample without giving a name. Anything a person decides or adds still needs one.
export const GUEST = "Guest";

// The invented sample documents shipped with the app (no real fund text).
export const SAMPLES = [
  {
    name: "lanternfield-subscription-agreement",
    title: "Lanternfield Growth Partners II",
    role: "first",
    about: "A made-up subscription agreement with mistakes in it.",
  },
  {
    name: "kestrel-bay-subscription-booklet",
    title: "Kestrel Bay Infrastructure Fund I",
    role: "first",
    about: "A made-up subscription booklet with mistakes in it, written in another style.",
  },
  {
    name: "kestrel-bay-subscription-booklet-v2",
    title: "Kestrel Bay Infrastructure Fund I, after the fund has answered",
    role: "corrected",
    about: "The fund answered 22 questions about the first version and sent a corrected file. The app has checked it against the answers.",
  },
  {
    name: "lanternfield-subscription-agreement-v2",
    title: "Lanternfield Growth Partners II, corrected",
    role: "corrected",
    about: "What the fund sends back on its own page.",
  },
] as const;

// For each sample: the invented fund's corrected file, and its invented answers (samples/demo).
export const FUND_SIDE: Record<string, { corrected: string; answers: string }> = {
  "lanternfield-subscription-agreement": {
    corrected: "lanternfield-subscription-agreement-v2",
    answers: "lanternfield-fund-answers.json",
  },
  "kestrel-bay-subscription-booklet": {
    corrected: "kestrel-bay-subscription-booklet-v2",
    answers: "kestrel-round1-fund-answers.json",
  },
};
// "lanternfield-subscription-agreement.docx" -> "lanternfield-subscription-agreement"
export const sampleOf = (fileName: string) => {
  const name = fileName.replace(/\.(docx|pdf)$/, "");
  return isSample(name) ? name : null;
};
// The one the first page and the guided example use.
export const EXAMPLE_SAMPLE = "lanternfield-subscription-agreement";
export const isSample = (n: string) => SAMPLES.some((s) => s.name === n);
