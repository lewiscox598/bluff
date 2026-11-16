// GET /healthz: "ok <build>" (task P3-15), which infra/deploy-site.sh waits for, so it knows the new code is the
// one running. The build is the git short hash, baked in when deploy-site.sh builds (next.config.mjs); "dev"
// otherwise. It reads nothing and touches no setting, the database or the tenant.
export const dynamic = 'force-dynamic';

export function GET() {
  return new Response(`ok ${process.env.BLUFF_BUILD}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
