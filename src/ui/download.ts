/** Saves a JSON value as a file via a temporary object URL (no extra permissions). */
export function downloadJson(filename: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function timestampForFilename(d = new Date()): string {
  return d.toISOString().slice(0, 19).replace(/[:T]/g, '-');
}
