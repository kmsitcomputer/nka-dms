/** True for fetch-level connectivity failures, distinct from API 4xx/5xx errors. */
export function isNetworkFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (!(error instanceof Error)) return false;
  return /network request failed|failed to fetch|network error|unable to resolve host|connection refused|connection reset|timed out|timeout/i.test(error.message);
}
