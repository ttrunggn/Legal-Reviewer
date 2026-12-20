import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The sample documents and ground-truth files are read from disk by API routes,
  // so they must be bundled with those serverless functions on Vercel.
  outputFileTracingIncludes: {
    "/api/samples/[name]": ["./samples/*.docx", "./samples/*.pdf"],
    "/api/evaluate": ["./samples/**/*"],
    "/api/reviews": ["./samples/*.docx", "./samples/*.pdf"],
    "/api/demo": ["./samples/*.docx", "./samples/demo/*"],
  },
  serverExternalPackages: ["mammoth", "unpdf"],
};

export default nextConfig;
