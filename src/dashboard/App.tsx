import { lazy, Suspense, type ComponentType } from 'react';
import type { Dimension } from '../core/analytics';
import { useRoute } from '../ui/router';
import { Sidebar } from './Sidebar';
import { OverviewPage } from './pages/OverviewPage';

// Overview is the landing page, so it ships with the dashboard. Every other
// page (and the code only it needs, such as the capture form or backup
// import) loads the first time it is opened.
const named = <K extends string>(load: () => Promise<Record<K, ComponentType<any>>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const ActivityPage = named(() => import('./pages/ActivityPage'), 'ActivityPage');
const AnalyticsPage = named(() => import('./pages/AnalyticsPage'), 'AnalyticsPage');
const BreakdownPage = named(() => import('./pages/BreakdownPage'), 'BreakdownPage');
const CapturePage = named(() => import('./pages/CapturePage'), 'CapturePage');
const GitHubPage = named(() => import('./pages/GitHubPage'), 'GitHubPage');
const GroupPage = named(() => import('./pages/GroupPage'), 'GroupPage');
const ImportPage = named(() => import('./pages/ImportPage'), 'ImportPage');
const QuestionDetailPage = named(() => import('./pages/QuestionDetailPage'), 'QuestionDetailPage');
const QuestionsPage = named(() => import('./pages/QuestionsPage'), 'QuestionsPage');
const SettingsPage = named(() => import('./pages/SettingsPage'), 'SettingsPage');
const StatsPage = named(() => import('./pages/StatsPage'), 'StatsPage');
const WelcomePage = named(() => import('./pages/WelcomePage'), 'WelcomePage');

const BREAKDOWNS: Record<string, Dimension> = {
  platforms: 'platform',
  subjects: 'subject',
  topics: 'topic',
  languages: 'language',
  difficulty: 'difficulty',
};

export function App() {
  const route = useRoute();
  const [section = 'overview', id, sub] = route.path;

  if (section === 'welcome') {
    // First-run setup: no sidebar, one thing at a time.
    return (
      <main className="min-h-screen px-6 py-12">
        <Suspense fallback={<p className="text-sm text-muted" role="status">Loading…</p>}>
          <WelcomePage />
        </Suspense>
      </main>
    );
  }

  let page;
  let active = section;
  if (section === 'capture') {
    page = <CapturePage key={route.params.toString()} params={route.params} />;
    active = '';
  } else if (section === 'q' && id && sub === 'edit') {
    page = <CapturePage key={`edit-${id}`} editId={id} params={route.params} />;
    active = 'questions';
  } else if (section === 'q' && id) {
    page = <QuestionDetailPage key={id} id={id} />;
    active = 'questions';
  } else if (section === 'questions') {
    page = <QuestionsPage params={route.params} />;
  } else if (BREAKDOWNS[section] && id) {
    page = <GroupPage key={`${section}/${id}`} dim={BREAKDOWNS[section]} groupKey={id} />;
  } else if (BREAKDOWNS[section]) {
    page = <BreakdownPage key={section} dim={BREAKDOWNS[section]} />;
  } else if (section === 'activity') {
    page = <ActivityPage />;
  } else if (section === 'analytics') {
    page = <AnalyticsPage />;
  } else if (section === 'stats') {
    page = <StatsPage />;
  } else if (section === 'github') {
    page = <GitHubPage />;
  } else if (section === 'import') {
    page = <ImportPage />;
  } else if (section === 'settings') {
    page = <SettingsPage />;
  } else {
    page = <OverviewPage />;
    active = 'overview';
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active={active} />
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-4 py-5 md:px-8 md:py-8">
          <Suspense fallback={<p className="text-sm text-muted" role="status">Loading…</p>}>
            {/* Re-keyed per page (not per filter change), so each page eases in once. */}
            <div key={`${section}/${id ?? ''}/${sub ?? ''}`} className="kc-rise">
              {page}
            </div>
          </Suspense>
        </div>
      </main>
    </div>
  );
}
