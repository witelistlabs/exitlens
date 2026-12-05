import { errorResponse } from "@/lib/errors";
import { scanWallet } from "@/lib/server/wallet";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Read-only wallet scan. It takes a public address and never asks for a signature. */
export async function GET(request: Request) {
  try {
    const owner = new URL(request.url).searchParams.get("owner") ?? "";
    return Response.json(await scanWallet(owner));
  } catch (error) {
    return errorResponse(error);
  }
}
