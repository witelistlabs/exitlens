import { errorResponse } from "@/lib/errors";
import { trendingMarkets } from "@/lib/server/market";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await trendingMarkets());
  } catch (error) {
    return errorResponse(error);
  }
}
