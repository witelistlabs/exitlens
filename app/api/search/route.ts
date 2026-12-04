import { errorResponse } from "@/lib/errors";
import { searchMarkets } from "@/lib/server/market";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q") ?? "";
  try {
    return Response.json(await searchMarkets(query));
  } catch (error) {
    return errorResponse(error);
  }
}
