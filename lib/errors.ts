export function safeMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : "Something went wrong";
  return raw
    .replace(/mongodb(\+srv)?:\/\/\S+/gi, "mongodb://***")
    .replace(/Bearer\s+\S+/gi, "Bearer ***")
    .replace(/(access_token|refresh_token|client_secret)(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1$2***")
    .slice(0, 500);
}
