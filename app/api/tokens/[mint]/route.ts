import { errorResponse } from "@/lib/errors";
import { loadToken } from "@/lib/server/market";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_request: Request, context: { params: Promise<{ mint: string }> }) {
  try {
    const { mint } = await context.params;
    return Response.json(await loadToken(mint));
  } catch (error) {
    return errorResponse(error);
  }
}
