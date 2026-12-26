import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The sample documents and ground-truth files are read from disk by API routes,
  // so they must be bundled with those serverless functions on Vercel.
  outputFileTracingIncludes: {
    "/api/samples/[name]": ["./samples/*.docx", "./samples/*.pdf"],
    "/api/reviews": ["./samples/*.docx", "./samples/*.pdf", "./samples/demo/*"],
    "/api/fund/[token]": ["./samples/*.docx", "./samples/demo/*"],
    "/api/fund/[token]/file": ["./samples/*.docx", "./samples/demo/*"],
    "/api/demo": ["./samples/*.docx", "./samples/demo/*"],
  },
  // Pages that are no longer in the app lead to the list of contracts.
  redirects: async () =>
    ["performance", "prototype", "evaluation", "learning", "checks", "governance"].map((page) => ({
      source: `/${page}`,
      destination: "/",
      permanent: false,
    })),
  serverExternalPackages: ["mammoth", "unpdf"],
};

export default nextConfig;
