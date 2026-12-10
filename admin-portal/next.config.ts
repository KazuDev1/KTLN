import type { NextConfig } from "next";

const apiOrigin = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "");
const minioImageOriginValue = process.env.MINIO_IMAGE_ORIGIN?.trim();
let minioImageOrigin: string | undefined;

if (minioImageOriginValue) {
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(minioImageOriginValue);
  } catch {
    throw new Error("MINIO_IMAGE_ORIGIN must be an exact HTTP(S) origin.");
  }

  if (
    (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") ||
    parsedOrigin.origin !== minioImageOriginValue
  ) {
    throw new Error("MINIO_IMAGE_ORIGIN must be an exact HTTP(S) origin.");
  }

  minioImageOrigin = parsedOrigin.origin;
}

const turnstileOrigin = "https://challenges.cloudflare.com";
const isProduction = process.env.NODE_ENV === "production";
const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  [
    "img-src 'self' data: blob:",
    ...(minioImageOrigin ? [minioImageOrigin] : []),
  ].join(" "),
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"} ${turnstileOrigin}`,
  `frame-src 'self' ${turnstileOrigin}`,
  `connect-src 'self'${apiOrigin ? ` ${apiOrigin}` : ""} ${turnstileOrigin}`,
].join("; ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
