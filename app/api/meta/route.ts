import { isDemoMode } from "@/lib/errors";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ demo: isDemoMode() });
}
