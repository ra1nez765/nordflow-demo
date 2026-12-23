import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { todo } from '../engine/today';
import { missing } from '../engine/parse';
import { Answers } from './Answers';
import { Button, Icon, type IconName } from './bits';
import { Cover, TELEGRAM } from './Cover';
import { DealPage } from './DealPage';
import { Deals } from './Deals';
import { Inbox } from './Inbox';
import { Offer } from './Offer';
import { Palette } from './Palette';
import { Rules } from './Rules';
import { Modal } from './Sheet';
import { Shop } from './Shop';
import { loadStudio } from './Stage';
import { go, useMedia, useRoute, useStore } from './store';
import { Today } from './Today';
import { Tour } from './Tour';

const TABS: { id: string; title: string; icon: IconName; more?: boolean }[] = [
  { id: 'today', title: 'Сегодня', icon: 'today' },
  { id: 'inbox', title: 'Входящие', icon: 'inbox' },
  { id: 'deals', title: 'Сделки', icon: 'board' },
  { id: 'shop', title: 'Цех', icon: 'shop' },
  { id: 'answers', title: 'Ответы', icon: 'book', more: true },
  { id: 'rules', title: 'Правила', icon: 'flow', more: true },
];

export const Logo = () => (
  <a className="logo" href="#/" aria-label="NordFlow, на обложку">
    Nord<span>Flow</span>
  </a>
);

export function App() {
  const [raw, id] = useRoute();
  // Раньше сводка была отдельным разделом, старые ссылки ведут в «Сегодня»
  const page = raw === 'summary' ? 'today' : raw;
  const { s, now, act, toast, toasts, undo, dismiss, reset, setTyping } = useStore();
  const [find, setFind] = useState(false);
  const [more, setMore] = useState(false);
  const [tour, setTour] = useState(false);
  const phone = useMedia('(max-width: 899px)');
  const tab = TABS.find((t) => t.id === page);
  const offer = page === 'offer' ? s.deals.find((d) => d.id === id && d.offer) : undefined;
  const deal = page === 'deals' && id ? s.deals.find((d) => d.id === id) : undefined;
  const counts: Record<string, number> = { today: todo(s, now).length, inbox: s.leads.filter((l) => l.status === 'new').length };
  const queued = s.leads.filter((l) => l.status === 'queued').length;

  useEffect(() => {
    document.title = tab ? `${tab.title} · NordFlow` : offer ? 'Предложение мастерской' : 'NordFlow: заявка из переписки в CRM';
    scrollTo(0, 0);
  }, [tab, offer?.id, deal?.id]);
  useEffect(() => { void loadStudio(); }, []);
  // Уведомление прошлого экрана на новом уже не нужно
  useEffect(() => { toasts.filter((t) => t.on !== location.hash).forEach((t) => dismiss(t.id)); }, [raw, id]); // eslint-disable-line react-hooks/exhaustive-deps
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

  // Вымышленный клиент отвечает на уточнение через пару секунд, на каком бы экране ни был менеджер
  const waiting = s.leads.find((l) => l.status === 'asked' && l.reply);
  useEffect(() => {
    if (!waiting) return;
    const a = setTimeout(() => setTyping(waiting.id), 700);
    const b = setTimeout(() => {
      setTyping(null);
      act({ type: 'client', leadId: waiting.id, text: waiting.reply! });
      if (!location.hash.includes(waiting.id)) toast({ text: `${waiting.fields.name ?? 'Клиент'}: пришёл ответ.`, link: { label: 'Открыть', to: `inbox/${waiting.id}` } });
    }, 2600);
    return () => { clearTimeout(a); clearTimeout(b); setTyping(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting?.id]);

  const toggleCrm = () => {
    act({ type: 'crm', online: !s.crmOnline });
    toast({ text: s.crmOnline ? 'CRM отключена. Заявки будут ждать в очереди.' : queued ? `CRM на связи. Из очереди отправлено: ${queued}` : 'CRM снова на связи.' });
  };
  const startTour = () => {
    toasts.forEach((t) => dismiss(t.id));
    setMore(false);
    setTour(true);
  };
  const again = () => { reset(); setMore(false); go('today'); toast({ text: 'Демо возвращено к началу.' }); };

  const crm = (
    <button type="button" role="switch" aria-checked={s.crmOnline} className="crm-switch" onClick={toggleCrm} aria-label={s.crmOnline ? 'CRM на связи' : `CRM отключена, ждут отправки: ${queued}`} title="Проверьте, что будет при сбое">
      <i /><span>{s.crmOnline ? 'CRM на связи' : queued ? `Ждут CRM: ${queued}` : 'CRM отключена'}</span>
    </button>
  );
  const link = (t: (typeof TABS)[number]) => (
    <a key={t.id} href={`#/${t.id}`} aria-current={t.id === page ? 'page' : undefined} onClick={() => setMore(false)}>
      {t.id === page && !(phone && t.more) && <motion.i layoutId="tab" className="tab-mark" transition={{ type: 'spring', stiffness: 460, damping: 36 }} />}
      <Icon name={t.icon} size={22} />
      <span>{t.title}</span>
      {counts[t.id] > 0 && <b className="count">{counts[t.id]}</b>}
    </a>
  );

  return (
    <>
      {offer ? <Offer deal={offer} /> : !tab ? <Cover onTour={startTour} /> : (
        <div className="app">
          <header className="rail">
            <Logo />
            <nav aria-label="Разделы">
              {TABS.filter((t) => !phone || !t.more).map(link)}
              {phone && (
                <button type="button" aria-expanded={more} aria-current={tab.more ? 'page' : undefined} onClick={() => setMore(true)}>
                  {tab.more && <motion.i layoutId="tab" className="tab-mark" />}
                  <Icon name="more" size={22} /><span>Ещё</span>
                </button>
              )}
            </nav>
            <div className="rail-end">
              <button type="button" className="rail-btn" onClick={() => setFind(true)} aria-label="Найти сделку, заявку или раздел"><Icon name="search" size={20} /><span>Найти</span><kbd>Ctrl K</kbd></button>
              <button type="button" className="rail-btn" onClick={startTour}><Icon name="play" size={20} /><span>Показ за минуту</span></button>
              {crm}
              <p className="maker">Сделал Никита Тихомиров<a href={TELEGRAM} target="_blank" rel="noreferrer">Написать в Telegram</a></p>
            </div>
          </header>
          <main className={`page page-${page}${deal ? ' page-deal' : ''}`}>
            {page === 'today' && <Today />}
            {page === 'inbox' && <Inbox id={id} />}
            {page === 'deals' && (deal ? <DealPage deal={deal} /> : <Deals />)}
            {page === 'shop' && <Shop />}
            {page === 'answers' && <Answers />}
            {page === 'rules' && <Rules />}
            {!deal && page !== 'inbox' && (
              <footer className="demo-note">
                Мастерская и клиенты вымышлены, данные живут в этой вкладке. <button type="button" className="link" onClick={again}>Начать заново</button>
              </footer>
            )}
          </main>
        </div>
      )}
      <AnimatePresence>
        {more && (
          <Modal label="Ещё" className="more" onClose={() => setMore(false)} from={{ y: 120, x: 0 }}>
            {TABS.filter((t) => t.more).map(link)}
            <button type="button" onClick={startTour}><Icon name="play" size={22} /><span>Показ за минуту</span></button>
            <button type="button" onClick={again}><Icon name="retry" size={22} /><span>Начать демо заново</span></button>
            {crm}
            <p className="maker">Сделал Никита Тихомиров<a href={TELEGRAM} target="_blank" rel="noreferrer">Написать в Telegram</a></p>
            <Button onClick={() => setMore(false)}>Закрыть</Button>
          </Modal>
        )}
      </AnimatePresence>
      <AnimatePresence>{find && <Palette onClose={() => setFind(false)} />}</AnimatePresence>
      <AnimatePresence>{tour && <Tour onClose={() => setTour(false)} />}</AnimatePresence>
      <div className="toasts" role="status">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} layout className="toast" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12, pointerEvents: 'none', transition: { duration: 0.15 } }}>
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
