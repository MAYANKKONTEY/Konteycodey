/** Path segments without empty parts: "/a/b/" -> ["a", "b"]. */
export function pathSegments(url: URL): string[] {
  return url.pathname.split('/').filter((s) => s.length > 0).map((s) => decodeURIComponent(s));
}

/** Origin + path with no query/hash and exactly one trailing slash policy applied. */
export function stripVolatile(url: URL, opts: { trailingSlash: boolean }): string {
  let path = url.pathname.replace(/\/+$/, '');
  if (opts.trailingSlash) path += '/';
  if (path === '') path = '/';
  return `https://${url.hostname.toLowerCase()}${path}`;
}

const TRACKING_PARAMS = /^(utm_[a-z]+|ref|referrer|source|fbclid|gclid)$/i;

/** Keeps meaningful query params (sorted) but drops tracking params and the hash. */
export function withoutTracking(url: URL): string {
  const params = [...url.searchParams.entries()]
    .filter(([k]) => !TRACKING_PARAMS.test(k))
    .sort(([a], [b]) => a.localeCompare(b));
  const query = params.length ? `?${new URLSearchParams(params).toString()}` : '';
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return `https://${url.hostname.toLowerCase()}${path}${query}`;
}
