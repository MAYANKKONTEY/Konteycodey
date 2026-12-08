/**
 * Git object IDs computed locally, so unchanged files are detected without
 * uploading them (docs/04-github.md, "No-op detection").
 */
const encoder = new TextEncoder();

export function utf8(s: string): Uint8Array {
  return encoder.encode(s);
}

/** SHA-1 of `blob <size>\0<content>`, the ID Git and GitHub give a file. */
export async function gitBlobSha(content: string | Uint8Array): Promise<string> {
  const body = typeof content === 'string' ? utf8(content) : content;
  const header = utf8(`blob ${body.byteLength}\0`);
  const buf = new Uint8Array(header.byteLength + body.byteLength);
  buf.set(header, 0);
  buf.set(body, header.byteLength);
  const digest = await crypto.subtle.digest('SHA-1', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
