/**
 * License files shipped inside the extension: konteyCodey's own LICENSE and
 * the licenses (and NOTICE files) of every production dependency bundled
 * into it, read from package-lock.json and node_modules at build time.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

interface LockPackage {
  version?: string;
  license?: string;
  dev?: boolean;
  devOptional?: boolean;
}

const NOTICE_FILE = /^(licen[cs]e|notice|copying)(\.|-|$)/i;

export function thirdPartyNotices(root: string): string {
  const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8')) as { packages: Record<string, LockPackage> };
  const sections: string[] = [];
  for (const [pkgPath, meta] of Object.entries(lock.packages).sort(([a], [b]) => a.localeCompare(b))) {
    if (!pkgPath || meta.dev || meta.devOptional) continue;
    const name = pkgPath.slice(pkgPath.lastIndexOf('node_modules/') + 'node_modules/'.length);
    const dir = path.join(root, pkgPath);
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => NOTICE_FILE.test(f)).sort() : [];
    const texts = files.map((f) => `--- ${f} ---\n${readFileSync(path.join(dir, f), 'utf8').trim()}`);
    sections.push(
      [`${name} ${meta.version ?? ''}`.trim(), `License: ${meta.license ?? 'see package'}`, ...(texts.length ? texts : ['(no license file in the package; see its package.json)'])].join(
        '\n',
      ),
    );
  }
  return [
    'Third-party software bundled in konteyCodey',
    '============================================',
    '',
    'konteyCodey includes the packages below. Each is used under its own license, reproduced here.',
    '',
    sections.join('\n\n' + '='.repeat(72) + '\n\n'),
    '',
  ].join('\n');
}
