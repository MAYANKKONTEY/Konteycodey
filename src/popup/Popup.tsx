import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type ReactNode } from 'react';
import { dedupeKey } from '../core/identity';
import { isSameLocalDay } from '../core/format';
import { db } from '../db/database';
import { detectFromUrl, PLATFORM_NAMES, type Detection } from '../platforms/registry';
import { Badge, Button, Logo } from '../ui/components';

interface ActiveTab {
  url: string | null;
  title: string | null;
}

/**
 * Reads the active tab. Because the extension has host permissions only for
 * supported platforms (and no `tabs` permission), Chrome reveals the URL and
 * title only on those sites; everywhere else both are undefined.
 */
async function readActiveTab(): Promise<ActiveTab> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return { url: tab?.url ?? null, title: tab?.title ?? null };
}

function openDashboard(hash: string) {
  void browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html') + hash });
  window.close();
}

export function Popup() {
  const [tab, setTab] = useState<ActiveTab | null>(null);
  useEffect(() => {
    void readActiveTab().then(setTab, () => setTab({ url: null, title: null }));
  }, []);

  const detection: Detection | null = tab ? detectFromUrl(tab.url) : null;
  const supported = detection && detection.platformId !== 'other' ? detection : null;

  const existing = useLiveQuery(async () => {
    if (!supported) return null;
    const key = dedupeKey({
      platformId: supported.platformId,
      platformQuestionId: supported.platformQuestionId,
      canonicalUrl: supported.canonicalUrl,
      title: '',
    });
    return (await db.questions.where('dedupeKey').equals(key).first()) ?? null;
  }, [supported?.canonicalUrl, supported?.platformQuestionId]);

  const today = useLiveQuery(async () => {
    const now = new Date();
    const all = await db.questions.toArray();
    return {
      saved: all.filter((q) => isSameLocalDay(q.createdAt, now)).length,
      solved: all.filter((q) => q.status === 'accepted' && isSameLocalDay(q.solvedAt, now)).length,
      total: all.length,
    };
  }, []);

  function capture() {
    const params = new URLSearchParams();
    if (tab?.url) params.set('url', tab.url);
    if (tab?.title) params.set('title', tab.title);
    openDashboard(`#/capture?${params.toString()}`);
  }

  return (
    <div className="flex w-[340px] flex-col gap-3 p-4 text-sm">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Logo size={26} />
          <div>
            <div className="font-semibold leading-tight tracking-tight">konteyCodey</div>
            <div className="text-[11px] text-subtle">Solve. Track. Learn. Prove.</div>
          </div>
        </div>
        <Button size="sm" variant="ghost" onClick={() => openDashboard('#/questions')}>
          Dashboard ↗
        </Button>
      </header>

      <section className="rounded-lg border border-border bg-surface p-3" aria-label="Current page">
        {tab === null ? (
          <p className="text-muted">Checking this tab…</p>
        ) : supported ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">Current platform</span>
              <Badge tone="accent">{PLATFORM_NAMES[supported.platformId]}</Badge>
            </div>
            {supported.isQuestionPage ? (
              <div className="text-xs text-muted">
                Question detected from URL: <span className="font-mono text-text">{supported.platformQuestionId}</span>
              </div>
            ) : supported.platformId === 'nextwave' ? (
              <div className="text-xs text-muted">Question pages on NextWave are recognised from Phase 2. You can still capture this page.</div>
            ) : (
              <div className="text-xs text-muted">This page is not a question page.</div>
            )}
            {existing ? (
              <Button variant="secondary" onClick={() => openDashboard(`#/q/${existing.id}`)}>
                Already saved · Open “{existing.title.length > 28 ? existing.title.slice(0, 27) + '…' : existing.title}”
              </Button>
            ) : (
              <Button variant="primary" onClick={capture}>
                Capture this question
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted">This site is not a supported platform, so konteyCodey cannot see it. You can still add any question by hand.</p>
            <Button variant="primary" onClick={() => openDashboard('#/capture')}>
              Add a question manually
            </Button>
          </div>
        )}
      </section>

      <section className="grid grid-cols-3 gap-2" aria-label="Today">
        <Mini label="Saved today" value={today?.saved} />
        <Mini label="Solved today" value={today?.solved} />
        <Mini label="Library" value={today?.total} />
      </section>

      <section className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface text-xs">
        <Row label="Active timer" value="Arrives in Phase 2" />
        <Row label="GitHub" value="Not connected (Phase 3)" />
      </section>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
      <div className="text-[11px] text-muted">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{value ?? '—'}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      <span className="text-muted">{label}</span>
      <span className="text-right text-subtle">{value}</span>
    </div>
  );
}
