import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { missing } from '../engine/parse';
import { Answers } from './Answers';
import { Button, Icon, type IconName } from './bits';
import { Cover } from './Cover';
import { Deals } from './Deals';
import { Inbox } from './Inbox';
import { Palette } from './Palette';
import { Rules } from './Rules';
import { go, useRoute, useStore } from './store';
import { Summary } from './Summary';
import { Tour } from './Tour';

const TABS: { id: string; title: string; icon: IconName }[] = [
  { id: 'inbox', title: 'Входящие', icon: 'inbox' },
  { id: 'deals', title: 'Сделки', icon: 'board' },
  { id: 'answers', title: 'Ответы', icon: 'book' },
  { id: 'summary', title: 'Сводка', icon: 'chart' },
  { id: 'rules', title: 'Правила', icon: 'flow' },
];

export const Logo = () => (
  <a className="logo" href="#/" aria-label="NordFlow, на обложку">
    Nord<span>Flow</span>
  </a>
);

export function App() {
  const [page, id] = useRoute();
  const { s, act, toast, toasts, undo, dismiss, reset } = useStore();
  const [find, setFind] = useState(false);
  const [tour, setTour] = useState(false);
  const tab = TABS.find((t) => t.id === page);
  const fresh = s.leads.filter((l) => l.status === 'new').length;
  const queued = s.leads.filter((l) => l.status === 'queued').length;

  useEffect(() => {
    document.title = tab ? `${tab.title} · NordFlow` : 'NordFlow: заявка из переписки в CRM';
    scrollTo(0, 0);
  }, [tab]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
        e.preventDefault();
        setFind((v) => !v);
      }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);

  const toggleCrm = () => {
    act({ type: 'crm', online: !s.crmOnline });
    toast({ text: s.crmOnline ? 'CRM отключена. Заявки будут ждать в очереди.' : queued ? `CRM на связи. Из очереди отправлено: ${queued}` : 'CRM снова на связи.' });
  };
  const startTour = () => {
    toasts.forEach((t) => dismiss(t.id));
    setTour(true);
    if (!tab) go('inbox');
  };

  return (
    <>
      {!tab ? (
        <Cover onTour={startTour} />
      ) : (
        <div className="app">
          <header className="bar">
            <Logo />
            <nav className="tabs" aria-label="Разделы">
              {TABS.map((t) => (
                <a key={t.id} href={`#/${t.id}`} aria-current={t.id === page ? 'page' : undefined}>
                  <Icon name={t.icon} size={22} />
                  <span>{t.title}</span>
                  {t.id === 'inbox' && fresh > 0 && <b className="count">{fresh}</b>}
                  {t.id === page && <motion.i layoutId="tab" className="tab-line" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
                </a>
              ))}
            </nav>
            <div className="bar-tools">
              <button type="button" className="search-btn" onClick={() => setFind(true)} aria-label="Найти сделку, заявку или раздел">
                <Icon name="search" size={18} />
                <span>Найти</span>
                <kbd>Ctrl K</kbd>
              </button>
              <button type="button" role="switch" aria-checked={s.crmOnline} className="crm-switch" onClick={toggleCrm} aria-label={s.crmOnline ? 'CRM на связи' : `CRM отключена, ждут отправки: ${queued}`} title="Проверьте, что будет при сбое">
                <i />
                <span>CRM<span className="wide">{s.crmOnline ? ' на связи' : ' отключена'}</span>{!s.crmOnline && queued ? `, ждут: ${queued}` : ''}</span>
              </button>
              <Button className="tour-btn" icon="play" onClick={startTour}>Показать</Button>
            </div>
          </header>
          <main className={`page page-${page}`}>
            {page === 'inbox' && <Inbox id={id} />}
            {page === 'deals' && <Deals id={id} />}
            {page === 'answers' && <Answers />}
            {page === 'summary' && <Summary />}
            {page === 'rules' && <Rules />}
          </main>
          <footer className="demo-note">
            Демо: мастерская и клиенты вымышлены, данные живут в этой вкладке.{' '}
            <button type="button" className="link" onClick={() => { reset(); go(page); toast({ text: 'Демо возвращено к началу.' }); }}>Начать заново</button>
          </footer>
        </div>
      )}
      <AnimatePresence>{find && <Palette onClose={() => setFind(false)} />}</AnimatePresence>
      <AnimatePresence>{tour && <Tour onClose={() => setTour(false)} />}</AnimatePresence>
      <div className="toasts" role="status">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} layout className="toast" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}>
              <span>{t.text}</span>
              {t.undo && <button type="button" onClick={() => undo(t)}>Отменить</button>}
              {t.link && <button type="button" onClick={() => { go(t.link!.to); dismiss(t.id); }}>{t.link.label}</button>}
              <button type="button" aria-label="Закрыть" onClick={() => dismiss(t.id)}><Icon name="close" size={16} /></button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}

export const gaps = (f: Parameters<typeof missing>[0]) => {
  const names = { product: 'изделие', budget: 'бюджет', deadline: 'срок', contact: 'контакт' };
  return missing(f).map((k) => names[k]).join(', ');
};
