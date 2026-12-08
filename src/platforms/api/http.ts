/** Minimal fetch wrapper for public platform endpoints. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class PlatformApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'PlatformApiError';
  }
}

export async function getJson(fetchImpl: FetchLike, url: string, init: RequestInit = {}): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(url, { credentials: 'omit', ...init, headers: { accept: 'application/json', ...(init.headers ?? {}) } });
  } catch {
    throw new PlatformApiError('Network error: could not reach the platform. Check your connection.');
  }
  if (!res.ok) throw new PlatformApiError(`The platform answered ${res.status}`, res.status);
  try {
    return await res.json();
  } catch {
    throw new PlatformApiError('The platform sent something that is not JSON (it may be blocking automated requests).');
  }
}

export const defaultFetch: FetchLike = (input, init) => fetch(input, init);

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
