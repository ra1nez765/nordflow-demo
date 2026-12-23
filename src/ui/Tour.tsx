import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EXAMPLES } from '../engine/seed';
import { Button, Icon } from './bits';
import { go, newLeadId, useStore, type Do } from './store';

const HOLD = 7500;

/** Показ нажимает те же действия, что и человек: создаёт заявку, отправляет, переносит сделку. */
export function Tour({ onClose }: { onClose: () => void }) {
  const { act } = useStore();
  const id = useMemo(newLeadId, []);
  const steps = useMemo<{ text: string; to: string; run?: Do[] }[]>(() => [
    { to: `inbox/${id}`, text: 'Клиент написал в свободной форме. Слова из текста стали полями заявки, цвет показывает, что откуда взято.', run: [{ type: 'receive', id, channel: 'telegram', text: EXAMPLES(Date.now())[1].replace('@kirill_bar', '@kirill_tour') }] },
    { to: `inbox/${id}`, text: 'Связь с CRM пропала. Менеджер нажал «Взять в работу», заявка не потерялась и ждёт в очереди.', run: [{ type: 'crm', online: false }, { type: 'send', leadId: id }] },
    { to: 'deals', text: 'Связь вернулась, и заявка сама стала сделкой. Одной, даже если кнопку нажимали несколько раз.', run: [{ type: 'crm', online: true }] },
    { to: `deals/d-${id}`, text: 'В карточке этапы, следующий шаг и черновик ответа с ценой и сроком из прайса.', run: [{ type: 'move', dealId: `d-${id}`, stage: 'measure' }] },
    { to: 'answers', text: 'На вопрос клиента система отвечает цитатой из документа. Если ответа нет, так и говорит.' },
    { to: 'summary', text: 'Сводка считается из тех же сделок. Ширина плашки равна сумме, по ней можно открыть сделку.' },
  ], [id]);
  const [n, setN] = useState(0);
  const [play, setPlay] = useState(true);
  const done = useRef(-1);
  const last = n === steps.length - 1;

  useEffect(() => {
    // Каждый шаг выполняется один раз, даже если вернуться назад
    for (let i = done.current + 1; i <= n; i++) steps[i].run?.forEach(act);
    done.current = Math.max(done.current, n);
    go(steps[n].to);
  }, [n, steps, act]);
  useEffect(() => {
    if (!play || last) return;
    const t = setTimeout(() => setN(n + 1), HOLD);
    return () => clearTimeout(t);
  }, [n, play, last]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [onClose]);

  return (
    <motion.aside className="tour" aria-label="Показ" initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }}>
      <div className="tour-line" aria-hidden="true">{steps.map((_, i) => <i key={i} className={i < n || (i === n && last) ? 'full' : i === n ? (play ? 'run' : 'hold') : ''} style={{ animationDuration: `${HOLD}ms` }} />)}</div>
      <p aria-live="polite">{steps[n].text}</p>
      <div className="row">
        <button type="button" className="round" aria-label="Назад" disabled={!n} onClick={() => setN(n - 1)}><Icon name="back" /></button>
        {!last && <button type="button" className="round" aria-label={play ? 'Пауза' : 'Продолжить'} onClick={() => setPlay((v) => !v)}><Icon name={play ? 'pause' : 'play'} /></button>}
        {last ? <Button kind="main" onClick={() => { onClose(); go('deals'); }}>Попробовать самому</Button> : <Button kind="main" onClick={() => setN(n + 1)}>Дальше</Button>}
        <button type="button" className="round" aria-label="Закончить показ" onClick={onClose}><Icon name="close" /></button>
      </div>
    </motion.aside>
  );
}
