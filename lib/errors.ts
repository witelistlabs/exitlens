export class DataError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly source: string,
  ) {
    super(message);
    this.name = "DataError";
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof DataError) {
    return Response.json({ error: error.message, source: error.source }, { status: error.status });
  }
  const message = error instanceof Error ? error.message : "Request failed.";
  return Response.json({ error: message }, { status: 500 });
}

export function isDemoMode(): boolean {
  const value = process.env.DEMO_MODE;
  return value === "1" || value === "true";
}
