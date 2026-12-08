/**
 * GitHub sign-in without a backend or client secret (docs/05-security.md):
 * - a fine-grained personal access token pasted by the user, or
 * - the OAuth device flow with the public client ID of the user's own
 *   GitHub App (device flow enabled), including refresh-token renewal.
 */
import type { FetchLike } from './client';
import { getConfig, getToken, saveToken, type GithubToken } from './store';

const DEVICE_CODE_URL = 'https://github.com/login/device/code';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';

export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  /** Seconds between polls. */
  interval: number;
  expiresAt: number;
}

async function postForm(fetchImpl: FetchLike, url: string, form: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
    credentials: 'omit',
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok && !body.error) throw new Error(`GitHub answered ${res.status}`);
  return body;
}

export async function startDeviceFlow(clientId: string, fetchImpl: FetchLike, now = Date.now()): Promise<DeviceCode> {
  const r = await postForm(fetchImpl, DEVICE_CODE_URL, { client_id: clientId });
  if (typeof r.error === 'string') throw new Error(`GitHub refused the device code request: ${r.error_description ?? r.error}`);
  return {
    deviceCode: String(r.device_code),
    userCode: String(r.user_code),
    verificationUri: String(r.verification_uri ?? 'https://github.com/login/device'),
    interval: Number(r.interval ?? 5),
    expiresAt: now + Number(r.expires_in ?? 900) * 1000,
  };
}

function tokenFrom(r: Record<string, unknown>, now: number): GithubToken {
  return {
    accessToken: String(r.access_token),
    expiresAt: r.expires_in ? now + Number(r.expires_in) * 1000 : null,
    refreshToken: typeof r.refresh_token === 'string' ? r.refresh_token : null,
    refreshExpiresAt: r.refresh_token_expires_in ? now + Number(r.refresh_token_expires_in) * 1000 : null,
  };
}

export type PollResult = { state: 'pending'; interval: number } | { state: 'done'; token: GithubToken } | { state: 'failed'; error: string };

/** One poll of the token endpoint; the caller waits `interval` seconds between polls. */
export async function pollDeviceFlow(clientId: string, code: DeviceCode, fetchImpl: FetchLike, now = Date.now()): Promise<PollResult> {
  if (now > code.expiresAt) return { state: 'failed', error: 'The code expired. Start again.' };
  const r = await postForm(fetchImpl, TOKEN_URL, {
    client_id: clientId,
    device_code: code.deviceCode,
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
  });
  switch (r.error) {
    case undefined:
      return typeof r.access_token === 'string' ? { state: 'done', token: tokenFrom(r, now) } : { state: 'failed', error: 'No token in the response' };
    case 'authorization_pending':
      return { state: 'pending', interval: code.interval };
    case 'slow_down':
      return { state: 'pending', interval: Number(r.interval ?? code.interval + 5) };
    case 'expired_token':
      return { state: 'failed', error: 'The code expired. Start again.' };
    case 'access_denied':
      return { state: 'failed', error: 'You cancelled the authorization on GitHub.' };
    default:
      return { state: 'failed', error: String(r.error_description ?? r.error) };
  }
}

/** Renews an expiring device-flow token. Returns null when renewal is impossible. */
export async function refreshToken(clientId: string, token: GithubToken, fetchImpl: FetchLike, now = Date.now()): Promise<GithubToken | null> {
  if (!token.refreshToken || (token.refreshExpiresAt !== null && now > token.refreshExpiresAt)) return null;
  const r = await postForm(fetchImpl, TOKEN_URL, {
    client_id: clientId,
    grant_type: 'refresh_token',
    refresh_token: token.refreshToken,
  });
  if (typeof r.access_token !== 'string') return null;
  return tokenFrom(r, now);
}

/** Token provider for the API client: renews a token that expires within 5 minutes. */
export function tokenProvider(fetchImpl: FetchLike) {
  const renew = async (): Promise<boolean> => {
    const [token, config] = await Promise.all([getToken(), getConfig()]);
    if (!token || !config?.clientId) return false;
    const next = await refreshToken(config.clientId, token, fetchImpl);
    if (!next) return false;
    await saveToken(next);
    return true;
  };
  const get = async (): Promise<string> => {
    let token = await getToken();
    if (!token) throw new Error('GitHub is not connected');
    if (token.expiresAt !== null && token.expiresAt - Date.now() < 5 * 60_000 && (await renew())) token = await getToken();
    return token!.accessToken;
  };
  return { get, renew };
}
