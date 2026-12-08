import type { Dimension } from '../core/analytics';
import { useRoute } from '../ui/router';
import { Sidebar } from './Sidebar';
import { ActivityPage } from './pages/ActivityPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { BreakdownPage } from './pages/BreakdownPage';
import { CapturePage } from './pages/CapturePage';
import { GitHubPage } from './pages/GitHubPage';
import { GroupPage } from './pages/GroupPage';
import { ImportPage } from './pages/ImportPage';
import { OverviewPage } from './pages/OverviewPage';
import { QuestionDetailPage } from './pages/QuestionDetailPage';
import { QuestionsPage } from './pages/QuestionsPage';
import { SettingsPage } from './pages/SettingsPage';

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
    <div className="flex min-h-screen">
      <Sidebar active={active} />
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-8 py-8">{page}</div>
      </main>
    </div>
  );
}
