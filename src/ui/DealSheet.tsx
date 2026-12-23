import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { productById } from '../engine/catalog';
import { CHANNELS, check, draft, itemDetails, itemTitle, late, STAGES, type Deal, type StageId } from '../engine/crm';
import { ago, date, rub, time } from '../engine/format';
import { Button, Icon, Pic } from './bits';
import { Modal } from './Sheet';
import { go, useMedia, useStore } from './store';

const REASONS = ['Дорого', 'Не успели к сроку', 'Выбрали другую мастерскую', 'Передумали'];
const tomorrow = (now: number, h: number) => {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(h, 0, 0, 0);
  return d.getTime();
};

export function DealSheet({ deal: d, onMove }: { deal: Deal; onMove: (to: StageId) => void }) {
  const { s, now, act, toast } = useStore();
  const narrow = useMedia('(max-width: 899px)');
  const [reply, setReply] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [refuse, setRefuse] = useState(false);
  const p = d.fields.product && productById(d.fields.product);
  const at = STAGES.findIndex((x) => x.id === d.stage);
  const why = late(d, now);
  const lead = s.leads.find((l) => l.id === d.leadId);
  const close = () => go('deals');
  const setTask = (text: string, hour: number) => act({ type: 'task', dealId: d.id, task: { text, due: tomorrow(now, hour) } });

  return (
    <Modal label={`Сделка № ${d.num}`} className="sheet" onClose={close} from={narrow ? { y: 80, x: 0 } : { x: 80, y: 0 }}>
      <div className="sheet-x">
        <button type="button" className="round" onClick={close} aria-label="Закрыть"><Icon name="close" /></button>
      </div>
      <div className="sheet-hero" style={{ background: p?.color ?? '#e8e8ec' }}>
        {d.fields.product && <Pic id={d.fields.product} big />}
        <span className="sheet-num">№ {d.num}, {CHANNELS[d.channel]}</span>
      </div>
      <div className="sheet-body">
        <div className="sheet-title">
          <h2>{itemTitle(d.fields)}</h2>
          <strong>{rub(d.sum)}</strong>
          <p>{[itemDetails(d.fields), d.fields.deadline !== undefined && `к ${date(d.fields.deadline, now)}`].filter(Boolean).join(', ')}</p>
          <p>{[d.fields.name, d.fields.contact].filter(Boolean).join(', ') || 'Контакт не указан'}</p>
        </div>

        {d.lost ? (
          <div className="lost-box"><p>Отказ: {d.lost.toLowerCase()}</p><Button icon="retry" onClick={() => act({ type: 'lose', dealId: d.id })}>Вернуть в работу</Button></div>
        ) : (
          <div className="steps" role="group" aria-label="Этап сделки">
            {STAGES.map((x, i) => (
              <button key={x.id} type="button" className={i < at ? 'past' : ''} aria-pressed={i === at} onClick={() => onMove(x.id)}>
                {i === at && <motion.i layoutId="step" transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
                <span>{x.title}</span>
              </button>
            ))}
          </div>
        )}
        {why && <p className="check bad"><Icon name="clock" size={18} />Требует внимания: {why}</p>}
        {check(d.fields, now).filter((c) => c.kind === 'budget' || d.stage !== 'done').map((c) => <p key={c.kind} className={`check ${c.ok ? 'ok' : 'bad'}`}><Icon name={c.ok ? 'check' : 'warn'} size={18} />{c.text}</p>)}

        {!d.lost && (
          <section>
            <h3>Следующий шаг</h3>
            {d.task ? (
              <div className="task">
                <button type="button" className="tick" aria-label={`Выполнено: ${d.task.text}`} onClick={() => act({ type: 'task', dealId: d.id })}><Icon name="check" size={18} /></button>
                <p><b>{d.task.text}</b><span className={d.task.due < now ? 'late' : ''}>{date(d.task.due, now)}, {time(d.task.due)}</span></p>
              </div>
            ) : (
              <div className="row">
                <Button onClick={() => setTask('Позвонить клиенту', 11)}>Позвонить завтра</Button>
                <Button onClick={() => setTask('Отправить расчёт', 15)}>Отправить расчёт</Button>
                <Button onClick={() => setTask('Назначить замер', 12)}>Назначить замер</Button>
              </div>
            )}
          </section>
        )}

        <section>
          <h3>Ответ клиенту</h3>
          <AnimatePresence mode="wait" initial={false}>
            {reply === null ? (
              <motion.div key="b" exit={{ opacity: 0 }}><Button icon="edit" onClick={() => setReply(draft(d.fields, now))}>Составить по прайсу и срокам</Button></motion.div>
            ) : (
              <motion.div key="t" className="reply" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <textarea aria-label="Текст ответа" rows={5} value={reply} onChange={(e) => setReply(e.target.value)} />
                <div className="row">
                  <Button kind="main" disabled={!reply.trim()} onClick={() => { act({ type: 'say', leadId: d.leadId, text: reply }); act({ type: 'note', dealId: d.id, text: 'Клиенту отправлен ответ' }); setReply(null); toast({ text: 'Ответ добавлен в переписку.', link: { label: 'Открыть', to: `inbox/${d.leadId}` } }); }}>Отправить</Button>
                  <Button kind="quiet" onClick={() => setReply(null)}>Отмена</Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        <section>
          <h3>История</h3>
          <form className="note" onSubmit={(e) => { e.preventDefault(); act({ type: 'note', dealId: d.id, text: note }); setNote(''); }}>
            <input aria-label="Заметка" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Добавить заметку" />
            <Button type="submit" disabled={!note.trim()}>Добавить</Button>
          </form>
          <ol className="log">
            <AnimatePresence initial={false}>
              {d.log.map((l, i) => (
                <motion.li key={d.log.length - i} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}><span>{l.text}</span><time>{ago(l.at, now)}</time></motion.li>
              ))}
            </AnimatePresence>
          </ol>
        </section>

        <div className="sheet-end">
          {lead && <Button icon="inbox" onClick={() => go(`inbox/${lead.id}`)}>Переписка</Button>}
          {!d.lost && d.stage !== 'done' && (refuse ? (
            <div className="row">{REASONS.map((r) => <Button key={r} onClick={() => { const before = s; act({ type: 'lose', dealId: d.id, reason: r }); setRefuse(false); toast({ text: `№ ${d.num}: отказ, ${r.toLowerCase()}`, undo: before }); }}>{r}</Button>)}</div>
          ) : <Button kind="quiet" onClick={() => setRefuse(true)}>Отметить отказ</Button>)}
        </div>
      </div>
    </Modal>
  );
}
