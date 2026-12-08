import { useRoute } from '../ui/router';
import { Sidebar } from './Sidebar';
import { CapturePage } from './pages/CapturePage';
import { QuestionDetailPage } from './pages/QuestionDetailPage';
import { QuestionsPage } from './pages/QuestionsPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const route = useRoute();
  const [section = 'questions', id, sub] = route.path;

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
  } else if (section === 'settings') {
    page = <SettingsPage />;
  } else {
    page = <QuestionsPage params={route.params} />;
    active = 'questions';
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
