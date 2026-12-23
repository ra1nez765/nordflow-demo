import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { MATERIALS } from '../engine/catalog';
import { CHANNELS, check, draft, itemDetails, itemTitle, late, priceOf, STAGES, stageTitle, type Deal, type StageId } from '../engine/crm';
import { ago, date, rub, time } from '../engine/format';
import { workHour } from '../engine/seed';
import { daysBetween, jobEnd, MASTERS, progress, started } from '../engine/shop';
import { Button, Icon, Roll } from './bits';
import { Bill } from './Inbox';
import { Stage } from './Stage';
import { go, useMedia, useStore } from './store';

const REASONS = ['Дорого', 'Не успели к сроку', 'Выбрали другую мастерскую', 'Передумали'];

/** Сделка целиком: слева предмет и расчёт, справа работа с клиентом. */
export function DealPage({ deal: d }: { deal: Deal }) {
  const { s, now, act, toast } = useStore();
  const narrow = useMedia('(max-width: 899px)');
  const [reply, setReply] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [refuse, setRefuse] = useState(false);
  const [bill, setBill] = useState(false);
  const f = d.fields;
  const at = STAGES.findIndex((x) => x.id === d.stage);
  const why = late(d, now, s.jobs);
  const job = s.jobs.find((j) => j.dealId === d.id);
  const lead = s.leads.find((l) => l.id === d.leadId);
  const price = priceOf(f)?.price;
  // Стрелками листаем сделки в том же порядке, что на доске
  const order = STAGES.flatMap((x) => s.deals.filter((y) => y.stage === x.id && !y.lost));
  const n = order.findIndex((x) => x.id === d.id);
  const [prev, next] = [order[n - 1], n < 0 ? undefined : order[n + 1]];
  const free = !d.lost && d.stage !== 'make' && d.stage !== 'done' && !!f.product;

  useEffect(() => { setReply(null); setNote(''); setRefuse(false); }, [d.id]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (document.querySelector('[role=dialog]') || (e.target as Element).closest?.('input, textarea, select')) return;
      if (e.key === 'Escape') go('deals');
      if (e.key === 'ArrowLeft' && e.altKey === false && prev) go(`deals/${prev.id}`);
      if (e.key === 'ArrowRight' && e.altKey === false && next) go(`deals/${next.id}`);
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [prev, next]);

  const move = (to: StageId) => {
    if (to === d.stage) return;
    const undo = s;
    act({ type: 'move', dealId: d.id, stage: to });
    toast({ text: `№ ${d.num}: этап «${stageTitle(to)}»`, undo });
  };
  const setTask = (text: string, hour: number) => act({ type: 'task', dealId: d.id, task: { text, due: workHour(now, 1, hour) } });
  const offer = () => {
    act({ type: 'offer', dealId: d.id });
    toast({ text: 'Предложение у клиента. Посмотрите, что он увидит.', link: { label: 'Посмотреть', to: `offer/${d.id}` } });
  };

  /** Одна главная кнопка: она всегда ведёт сделку к следующему этапу. */
  const main = d.lost ? <Button kind="main" icon="retry" onClick={() => act({ type: 'lose', dealId: d.id })}>Вернуть в работу</Button>
    : d.stage === 'new' ? <Button kind="main" onClick={() => { move('measure'); setTask('Приехать на замер', 12); }}>Назначить замер на завтра</Button>
      : d.stage === 'measure' ? <Button kind="main" onClick={() => move('quote')}>Замер сделан, к расчёту <Icon name="arrow" /></Button>
        : d.stage === 'quote' && !d.offer ? <Button kind="main" disabled={!f.product} onClick={offer}>Отправить предложение <Icon name="arrow" /></Button>
          : d.stage === 'quote' ? <Button kind="main" icon="eye" onClick={() => go(`offer/${d.id}`)}>Открыть глазами клиента</Button>
            : d.stage === 'make' ? <Button kind="main" icon="check" onClick={() => move('done')}>Заказ готов</Button>
              : <p className="check ok"><Icon name="check" size={20} />Мебель готова, ждёт выдачи</p>;

  return (
    <div className="dealpage">
      <Stage f={f} progress={job ? progress(job, now) : undefined} pad={narrow ? { t: 62, b: job ? 128 : 66, l: 10, r: 10 } : { t: 84, b: job ? 146 : 128, l: 34, r: 34 }}>
        <div className="stage-bar">
          <a className="round" href="#/deals" aria-label="Все сделки"><Icon name="back" /></a>
          <span>№ {d.num}, {CHANNELS[d.channel]}{d.senior && ', ведёт старший'}</span>
          <a className={`round ${prev ? '' : 'off'}`} href={prev ? `#/deals/${prev.id}` : undefined} aria-label="Предыдущая сделка"><Icon name="back" /></a>
          <a className={`round ${next ? '' : 'off'}`} href={next ? `#/deals/${next.id}` : undefined} aria-label="Следующая сделка"><Icon name="arrow" /></a>
        </div>
        {free && (
          <div className="fitting">
            <div role="group" aria-label="Порода дерева">
              {MATERIALS.map((m) => <button key={m.id} type="button" className="swatch" data-wood={m.id} aria-pressed={(f.material ?? 'oak') === m.id} onClick={() => act({ type: 'spec', dealId: d.id, patch: { material: m.id } })}><i />{m.title}</button>)}
            </div>
            <div className="count-box" role="group" aria-label="Количество">
              <button type="button" aria-label="Меньше" disabled={(f.qty ?? 1) < 2} onClick={() => act({ type: 'spec', dealId: d.id, patch: { qty: (f.qty ?? 1) - 1 } })}>−</button>
              <b className="num">{f.qty ?? 1}</b>
              <button type="button" aria-label="Больше" onClick={() => act({ type: 'spec', dealId: d.id, patch: { qty: (f.qty ?? 1) + 1 } })}>+</button>
            </div>
          </div>
        )}
        {job && (
          <div className="making">
            <p><b>{started(job, now) ? `День ${daysBetween(job.start, now) + 1} из ${job.days}` : `Начнём ${date(job.start, now)}`}</b><span>{MASTERS[job.master]}, готово {date(jobEnd(job), now)}</span></p>
            <div><i style={{ width: `${progress(job, now) * 100}%` }} /></div>
            {started(job, now) && <p className="making-key"><span><i className="key-solid" />уже сделано</span><span><i className="key-ghost" />ещё в работе</span></p>}
          </div>
        )}
      </Stage>

      <div className="deal-side">
        <div className="deal-title">
          <h1>{itemTitle(f)}</h1>
          <strong><Roll key={d.id} value={d.sum} format={rub} /><small>{d.sum === price ? 'по прайсу' : 'бюджет клиента'}</small></strong>
          <p>{[f.name, f.contact].filter(Boolean).join(', ') || 'Контакт не указан'}</p>
          <p>{[itemDetails(f), f.deadline !== undefined && `нужно к ${date(f.deadline, now)}`].filter(Boolean).join(', ')}</p>
        </div>

        {d.lost ? <p className="lost-box">Отказ: {d.lost.toLowerCase()}</p> : (
          <div className="steps" role="group" aria-label="Этап сделки">
            {STAGES.map((x, i) => (
              <button key={x.id} type="button" className={i < at ? 'past' : ''} aria-pressed={i === at} onClick={() => move(x.id)}>
                {i === at && <motion.i layoutId="step" transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
                <span>{x.title}</span>
              </button>
            ))}
          </div>
        )}

        <div className="deal-main">
          {main}
          {d.offer && d.stage === 'quote' && <p>{d.offer.seenAt ? `Клиент открыл предложение ${ago(d.offer.seenAt, now)}` : `Предложение отправлено ${ago(d.offer.sentAt, now)}`}</p>}
          {d.stage === 'make' && <Button icon="shop" onClick={() => go('shop')}>Место в расписании</Button>}
        </div>

        {why && <p className="check bad"><Icon name="clock" size={18} />Требует внимания: {why}</p>}
        {d.stage !== 'make' && d.stage !== 'done' && !d.lost && check(f, now, s.jobs).map((c) => <p key={c.kind} className={`check ${c.ok ? 'ok' : 'bad'}`}><Icon name={c.ok ? 'check' : 'warn'} size={18} /><span>{c.text}</span></p>)}
        {price !== undefined && <button type="button" className="link more-link" aria-expanded={bill} onClick={() => setBill((v) => !v)}>{bill ? 'Свернуть расчёт' : 'Из чего складывается цена'}</button>}
        {bill && <Bill f={f} />}

        {!d.lost && d.stage !== 'done' && (
          <section>
            <h2>Задача</h2>
            {d.task ? (
              <div className="task">
                <button type="button" className="tick" aria-label={`Выполнено: ${d.task.text}`} onClick={() => act({ type: 'task', dealId: d.id })}><Icon name="check" size={18} /></button>
                <p><b>{d.task.text}</b><span className={d.task.due < now ? 'late' : ''}>{date(d.task.due, now)}, {time(d.task.due)}</span></p>
              </div>
            ) : (
              <div className="row">
                <Button onClick={() => setTask('Позвонить клиенту', 11)}>Позвонить завтра</Button>
                {d.stage === 'make' ? <Button onClick={() => setTask('Договориться о доставке', 15)}>Договориться о доставке</Button> : <Button onClick={() => setTask('Отправить расчёт', 15)}>Отправить расчёт</Button>}
              </div>
            )}
          </section>
        )}

        <section>
          <h2>Ответ клиенту</h2>
          <AnimatePresence mode="wait" initial={false}>
            {reply === null ? (
              <motion.div key="b" className="row" exit={{ opacity: 0 }}>
                <Button icon="edit" onClick={() => setReply(draft(f, now, s.jobs))}>Составить по прайсу и срокам</Button>
                {lead && <Button icon="inbox" onClick={() => go(`inbox/${lead.id}`)}>Переписка</Button>}
              </motion.div>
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
          <h2>История</h2>
          <form className="note" onSubmit={(e) => { e.preventDefault(); act({ type: 'note', dealId: d.id, text: note }); setNote(''); }}>
            <input aria-label="Заметка" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Добавить заметку" />
            <Button type="submit" disabled={!note.trim()}>Добавить</Button>
          </form>
          <ol className="log">
            <AnimatePresence initial={false}>
              {d.log.map((l, i) => (
                <motion.li key={`${d.id}${d.log.length - i}`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}><span>{l.text}</span><time>{ago(l.at, now)}</time></motion.li>
              ))}
            </AnimatePresence>
          </ol>
        </section>

        {!d.lost && d.stage !== 'done' && (
          <div className="deal-end">
            {refuse ? <div className="row">{REASONS.map((r) => <Button key={r} onClick={() => { const undo = s; act({ type: 'lose', dealId: d.id, reason: r }); setRefuse(false); toast({ text: `№ ${d.num}: отказ, ${r.toLowerCase()}`, undo }); }}>{r}</Button>)}</div>
              : <Button kind="quiet" onClick={() => setRefuse(true)}>Отметить отказ</Button>}
          </div>
        )}
      </div>
    </div>
  );
}
