import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState, type ReactNode } from 'react';
import { itemDetails, itemTitle, summary } from '../engine/crm';
import { days, plural, rub, date } from '../engine/format';
import type { Fields } from '../engine/parse';
import { overdue } from '../engine/shop';
import { todo, type Todo } from '../engine/today';
import { Button, Icon, photo, Pic, Roll, studioColor } from './bits';
import { Stage } from './Stage';
import { go, useMedia, useStore } from './store';

const WEEK = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const Word = ({ to, kind, children }: { to: string; kind: string; children: ReactNode }) => <a className="word" data-kind={kind} href={`#/${to}`}>{children}</a>;

export function Today() {
  const { s, now, act, toast } = useStore();
  const wide = useMedia('(min-width: 1180px)');
  const list = useMemo(() => todo(s, now), [s, now]);
  const r = useMemo(() => summary(s, now), [s, now]);
  const [over, setOver] = useState<string | null>(null);
  const shown = list.find((t) => t.id === over) ?? list.find((t) => t.product);
  const subject = (t?: Todo) => (t ? (s.leads.find((l) => l.id === t.about)?.fields ?? s.deals.find((d) => d.id === t.about)?.fields) : undefined);
  const calmJob = s.deals.find((d) => d.stage === 'make');
  const f: Fields = subject(shown) ?? calmJob?.fields ?? {};

  const fresh = s.leads.filter((l) => l.status === 'new').length;
  const behind = s.jobs.filter((j) => overdue(j, s.deals.find((d) => d.id === j.dealId)?.fields.deadline)).length;
  const stuck = r.waiting.filter((d) => d.stage !== 'make').length;
  const d = new Date(now);

  const doIt = (t: Todo) => {
    if (!t.run.length) { go(t.to!); return; }
    t.run.forEach(act);
    const asks = t.run.some((a) => a.type === 'ask');
    toast(asks ? { text: 'Вопрос отправлен, клиент ответит через пару секунд.' } : { text: `${t.title}. ${t.button}: готово.`, link: t.to ? { label: 'Открыть', to: t.to } : undefined });
  };

  return (
    <div className="today">
      <div className="today-top">
        <section className="today-main">
          <p className="today-date">{WEEK[d.getDay()]}, {date(now, now)}</p>
          <h1 className="say">
            {fresh > 0 ? <><Word to="inbox" kind="product">{fresh}{'\u00a0'}{plural(fresh, 'заявка ждёт', 'заявки ждут', 'заявок ждут')}</Word> решения. </> : 'Все заявки разобраны. '}
            {stuck > 0 && <><Word to="deals" kind="deadline">{stuck}{'\u00a0'}{plural(stuck, 'сделка стоит', 'сделки стоят', 'сделок стоят')}</Word> без движения. </>}
            {behind > 0 ? <>Цех <Word to="shop" kind="name">опаздывает с {behind === 1 ? 'одним заказом' : `заказами: ${behind}`}</Word>.</> : <>Цех <Word to="shop" kind="budget">успевает в срок</Word>.</>}
          </h1>
          {list.length ? (
            <ul className="todo">
              <AnimatePresence initial={false} mode="popLayout">
                {list.map((t, i) => {
                  const x = subject(t);
                  return (
                    <motion.li key={t.id} layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60, transition: { duration: 0.22 } }} transition={{ type: 'spring', stiffness: 420, damping: 38 }} className={wide && shown?.id === t.id ? 'on' : ''} onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(t.id)} onFocus={() => setOver(t.id)}>
                      <a href={t.to ? `#/${t.to}` : '#/rules'}>
                        {x ? <span data-morph={t.about}><Pic f={x} /></span> : <span className="pic pic-page"><Icon name="warn" /></span>}
                        <span className="todo-text"><b>{t.title}</b><small>{t.why}</small></span>
                      </a>
                      {t.sum ? <span className="todo-sum num">{rub(t.sum)}</span> : <span className="todo-sum" />}
                      <Button kind={i === 0 ? 'main' : 'plain'} onClick={() => doIt(t)}>{t.button}</Button>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          ) : (
            <motion.p className="todo-none" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}><Icon name="check" size={28} />На сегодня всё. Новое сообщение появится здесь само.</motion.p>
          )}
        </section>
        {wide && (
          <Stage f={f} className="today-stage" pad={{ t: 30, b: 110, l: 20, r: 20 }}>
            {f.product && <p className="stage-cap"><b>{itemTitle(f)}</b><span>{itemDetails(f)}</span></p>}
          </Stage>
        )}
      </div>

      <section className="money">
        <div className="money-head"><h2>Где сейчас деньги</h2><p><Roll value={r.money} format={rub} /> в {r.open} {plural(r.open, 'открытой сделке', 'открытых сделках', 'открытых сделках')}</p></div>
        <Money />
      </section>

      <section className="summary-cols">
        <div>
          <h2>Откуда приходят заявки</h2>
          {r.byChannel.map((c) => (
            <div key={c.id} className="channel">
              <p><b>{c.title}</b><span>{c.deals} из {c.leads} стали сделками</span></p>
              <div className="track"><motion.i initial={false} animate={{ width: `${(c.leads / Math.max(1, r.leads)) * 100}%` }}><motion.b initial={false} animate={{ width: `${c.leads ? (c.deals / c.leads) * 100 : 0}%` }} /></motion.i></div>
            </div>
          ))}
        </div>
        <div>
          <h2>Что ещё видно по цифрам</h2>
          <p className="fact"><b>{r.complete} из {r.leads}</b> заявок пришли сразу со всеми данными.</p>
          <p className="fact"><b>{days(Math.round(s.jobs.reduce((t, j) => t + j.days, 0) / Math.max(1, s.jobs.length)))}</b> в среднем занимает один заказ в цехе.</p>
          {r.lost.length > 0 && <p className="fact"><b>Отказы:</b> {r.lost.map((x) => `${x.reason.toLowerCase()} (${x.count})`).join(', ')}.</p>}
        </div>
      </section>
    </div>
  );
}

/** Ширина плашки равна сумме сделки, поэтому видно и этап, и самые крупные заказы. */
function Money() {
  const { s, now } = useStore();
  const r = useMemo(() => summary(s, now), [s, now]);
  const top = Math.max(1, ...r.byStage.map((x) => x.sum));
  return (
    <>
      {r.byStage.map((x) => (
        <div key={x.id} className={`money-row ${x.id === 'done' ? 'is-done' : ''}`}>
          <p><b>{x.title}</b><span>{x.count ? <Roll value={x.sum} format={rub} /> : 'пусто'}</span>{x.id === 'done' && <small>ждёт выдачи, в сумму не входит</small>}</p>
          <div className="money-bar">
            {s.deals.filter((d) => d.stage === x.id && !d.lost).map((d) => {
              const name = `№ ${d.num}, ${itemTitle(d.fields)}, ${rub(d.sum)}`;
              return (
                <motion.a layout layoutId={`m-${d.id}`} key={d.id} href={`#/deals/${d.id}`} style={{ flexGrow: 0, width: `${(d.sum / top) * 100}%`, background: studioColor(d.fields.product) }} aria-label={name} title={name}>
                  {d.fields.product && <img src={photo(d.fields.product, d.fields.material)} alt="" draggable={false} />}
                  <span aria-hidden="true"><b>{d.fields.name ?? itemTitle(d.fields)}</b><i>{rub(d.sum)}</i></span>
                </motion.a>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}
