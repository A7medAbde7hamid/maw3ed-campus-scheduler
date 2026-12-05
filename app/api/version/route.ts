import { COMMIT, COMMIT_SHORT, DEPLOYMENT, ENVIRONMENT } from "@/lib/version";

// The one place that says which build is serving. Public and read-only: it holds
// no data, and it is how a deployment is verified after a push.
export async function GET() {
  return Response.json({ commit: COMMIT, short: COMMIT_SHORT, deployment: DEPLOYMENT, environment: ENVIRONMENT }, { headers: { "cache-control": "no-store" } });
}
