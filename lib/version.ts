// Which build is running. Vercel injects the commit at build time; a local build
// says "dev". /api/version and the change log screen read this, so the college
// can tell which commit is live without asking anyone.
export const COMMIT = (process.env.VERCEL_GIT_COMMIT_SHA ?? "dev").trim();
export const COMMIT_SHORT = COMMIT === "dev" ? "dev" : COMMIT.slice(0, 7);
export const DEPLOYMENT = process.env.VERCEL_DEPLOYMENT_ID ?? null;
export const ENVIRONMENT = process.env.VERCEL_ENV ?? "local";
