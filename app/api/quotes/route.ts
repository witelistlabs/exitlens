import { errorResponse } from "@/lib/errors";
import { loadQuotes } from "@/lib/server/quotes";
import type { QuoteLadder } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const referenceKind: QuoteLadder["referenceKind"] = body.referenceKind === "user_input" ? "user_input" : "indicative_coingecko";
    const ladder = await loadQuotes({
      mint: String(body.mint ?? ""),
      decimals: Number(body.decimals),
      sizeUsd: Number(body.sizeUsd),
      referencePriceUsd: Number(body.referencePriceUsd),
      slippageBps: Number(body.slippageBps),
      referenceKind,
      multiples: Array.isArray(body.multiples) ? body.multiples.map(Number) : body.multiple != null ? [Number(body.multiple)] : undefined,
    });
    return Response.json(ladder);
  } catch (error) {
    return errorResponse(error);
  }
}
