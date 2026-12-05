import { NextResponse, type NextRequest } from "next/server";

// Content-Security-Policy, step two (brief SEC-02).
//
// The enforced policy in next.config.ts still allows 'unsafe-inline' for
// scripts, because the app cannot work without it until every inline script
// carries a nonce. This middleware issues a per-request nonce and sends a
// Report-Only policy that uses it, so real traffic shows what would break
// before anything is enforced. Next.js applies the nonce to its own script tags
// when it sees the policy on the request.
//
// What the audit found and what this does about it:
//   - A nonce only reaches the HTML of a route that is rendered per request.
//     Every page in this app is currently prerendered at build time, so their
//     script tags carry no nonce and this policy reports them as violations.
//   - Enforcement therefore needs a decision first: render the app dynamically
//     (costs caching) or replace inline scripts with hashed files.
//   - Reports also need a collector endpoint; none is configured, so this header
//     is inert today. It is here so the mechanism exists and the next step is
//     one change, not a rewrite.
// The enforced policy in next.config.ts is untouched by all of this.
export function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https://*.supabase.co",
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy-Report-Only", policy);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp|css|js)$).*)"],
};
