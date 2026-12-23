import { motion } from 'motion/react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { itemTitle, priceOf, type Deal } from '../engine/crm';
import { date, days, plural, rub } from '../engine/format';
import { addDays, daysBetween, dayStart, jobEnd, MASTERS, overdue, progress, shift, slot, started, workDays, type Job } from '../engine/shop';
import { Button, Icon, photo, Pic, studioColor } from './bits';
import { go, useMedia, useStore } from './store';

const ROW = 104;
const MONTH = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const spring = { type: 'spring', stiffness: 380, damping: 36 } as const;

/** Расписание трёх мастеров. Начатая работа стоит на месте, остальное можно перетащить: соседи расступаются сразу. */
export function Shop() {
  const { s, now, act, toast } = useStore();
  const narrow = useMedia('(max-width: 899px)');
  const mouse = useMedia('(hover: hover) and (pointer: fine)');
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [aim, setAim] = useState<{ id: string; master: number; start: number } | null>(null);
  const dragged = useRef(false);
  useLayoutEffect(() => {
    const el = box.current!;
    const see = new ResizeObserver(() => setRoom(el.clientWidth));
    see.observe(el);
    setRoom(el.clientWidth);
    return () => see.disconnect();
  }, []);

  const from = addDays(dayStart(now), -6);
  const total = Math.max(narrow ? 44 : 54, ...s.jobs.map((j) => daysBetween(from, jobEnd(j)) + 5));
  const step = Math.max(narrow ? 17 : 19, room / total);
  const x = (t: number) => daysBetween(from, t) * step;
  const grid = useMemo(() => Array.from({ length: total }, (_, i) => new Date(addDays(from, i))), [from, total]);
  const view = aim ? shift(s.jobs, aim.id, aim.master, aim.start, now) : s.jobs;
  const dealOf = (j: Job) => s.deals.find((d) => d.id === j.dealId)!;
  const behind = s.jobs.filter((j) => overdue(j, dealOf(j).fields.deadline)).length;
  const free = slot(s.jobs, 1, now);
  const waiting = s.deals.filter((d) => d.stage === 'quote' && !d.lost && d.fields.product);

  const put = (id: string, master: number, start: number) => {
    const undo = s;
    const was = s.jobs.find((j) => j.dealId === id)!;
    const next = shift(s.jobs, id, master, start, now).find((j) => j.dealId === id)!;
    if (next.master === was.master && next.start === was.start) return;
    act({ type: 'shift', dealId: id, master, start });
    toast({ text: `${MASTERS[next.master]} начнёт ${date(next.start, now)}, готово ${date(jobEnd(next), now)}.`, undo });
  };
  const plan = () => {
    const undo = s;
    act({ type: 'plan' });
    toast({ text: behind ? 'Срочные заказы встали первыми, цех успевает.' : 'Заказы уже стоят в лучшем порядке.', undo: behind ? undo : undefined });
  };

  const bar = (j: Job) => {
    const d = dealOf(j);
    const live = view.find((v) => v.dealId === j.dealId) ?? j;
    const own = aim?.id === j.dealId;
    // Перетаскиваемую карточку ведёт мышь, её место обозначает контур
    const at = own ? j : live;
    const over = overdue(at, d.fields.deadline);
    const begun = started(j, now);
    const cut = Math.max(0, -x(at.start));
    const width = at.days * step - cut - 4;
    return (
      <motion.div key={j.dealId} className="bar-at" initial={false} animate={{ x: x(at.start) + cut + 2, y: at.master * ROW + 12, width }} transition={spring} style={{ zIndex: own ? 5 : 1 }}>
        <motion.a
          href={`#/deals/${d.id}`}
          className={`job ${over ? 'is-late' : ''} ${begun ? 'is-on' : ''}`}
          data-id={d.id}
          style={{ background: studioColor(d.fields.product) }}
          drag={mouse && !begun}
          dragSnapToOrigin
          dragMomentum={false}
          draggable={false}
          whileDrag={{ scale: 1.03, boxShadow: '0 22px 44px rgba(20,21,26,.34)' }}
          aria-label={`${itemTitle(d.fields)}, ${d.fields.name ?? 'клиент'}, ${MASTERS[at.master]}, с ${date(at.start, now)} до ${date(jobEnd(at), now)}${over ? `, опоздание ${days(over)}` : ''}`}
          onDragStart={() => { dragged.current = true; }}
          onDrag={(_, p) => {
            const master = Math.min(MASTERS.length - 1, Math.max(0, j.master + Math.round(p.offset.y / ROW)));
            const start = addDays(j.start, Math.round(p.offset.x / step));
            if (!aim || aim.master !== master || aim.start !== start) setAim({ id: j.dealId, master, start });
          }}
          onDragEnd={() => { if (aim) put(aim.id, aim.master, aim.start); setAim(null); setTimeout(() => { dragged.current = false; }, 0); }}
          onClick={(e) => { if (dragged.current) e.preventDefault(); }}
          onKeyDown={(e) => {
            const by = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
            if (!by || begun) return;
            e.preventDefault();
            put(j.dealId, Math.min(MASTERS.length - 1, Math.max(0, j.master + by[0])), addDays(j.start, by[1] < 0 ? -1 : by[1] ? Math.ceil(j.days / 2) + 1 : 0));
          }}
        >
          {begun && <i className="job-done" style={{ width: `${Math.max(0, progress(j, now) * j.days * step - cut)}px` }} />}
          {d.fields.product && <img data-morph={d.id} src={photo(d.fields.product, d.fields.material)} alt="" draggable={false} />}
          <span><b>{itemTitle(d.fields)}</b><small>{d.fields.name}</small><em>{over ? `опоздание ${days(over)}` : begun ? `ещё ${days(daysBetween(now, jobEnd(j)))}` : `с ${date(at.start, now)}`}</em></span>
        </motion.a>
      </motion.div>
    );
  };
  const ghost = aim && view.find((v) => v.dealId === aim.id);

  return (
    <div className="shop">
      <div className="head">
        <div>
          <h1>Цех</h1>
          <p>{free.start > dayStart(now) ? <>Все мастера заняты. Ближайшее окно <b>{date(free.start, now)}</b>, освободится {MASTERS[free.master]}.</> : <>Мастер {MASTERS[free.master]} свободен, новый заказ можно начать сегодня.</>}</p>
        </div>
        <Button kind={behind ? 'main' : 'plain'} icon="flow" onClick={plan}>Разложить по срокам</Button>
      </div>

      {behind > 0 && <p className="shop-alarm"><Icon name="warn" size={22} /><span><b>{behind} {plural(behind, 'заказ не успевает', 'заказа не успевают', 'заказов не успевают')} к обещанной дате.</b> {mouse ? 'Перетащите его раньше или нажмите «Разложить по срокам».' : 'Нажмите «Разложить по срокам», и система переставит очередь.'}</span></p>}

      <div className="gantt">
        <ol className="masters">{MASTERS.map((m, i) => { const j = s.jobs.find((k) => k.master === i && started(k, now)); return <li key={m} style={{ height: ROW }}><b>{m}</b><span>{j ? `готово ${Math.round(progress(j, now) * 100)} %` : 'свободен'}</span></li>; })}</ol>
        <div className="gantt-scroll" ref={box} tabIndex={0} role="region" aria-label="Расписание по дням">
          <div className="gantt-in" style={{ width: total * step }}>
            <div className="days">
              {grid.map((d, i) => {
                const first = d.getDate() === 1 || i === 0;
                return (
                  <span key={+d} className={`${d.getDay() % 6 === 0 ? 'off' : ''} ${+d === dayStart(now) ? 'today' : ''}`} style={{ left: i * step, width: step }}>
                    {first && (i > 0 || grid.slice(0, 8).every((v) => v.getMonth() === d.getMonth())) && <b>{MONTH[d.getMonth()]}</b>}
                    {(+d === dayStart(now) || d.getDay() === 1) && <i>{d.getDate()}</i>}
                  </span>
                );
              })}
            </div>
            <div className="lanes" style={{ height: ROW * MASTERS.length }}>
              {MASTERS.map((m, i) => <i key={m} className={aim?.master === i ? 'lane over' : 'lane'} style={{ top: i * ROW, height: ROW }} />)}
              <i className="now-line" style={{ left: x(now) + step / 2 }} />
              {ghost && <motion.i className="hole" initial={false} animate={{ x: x(ghost.start) + 2, y: ghost.master * ROW + 12, width: ghost.days * step - 4 }} transition={spring}><span>с {date(ghost.start, now)}</span></motion.i>}
              {s.jobs.map(bar)}
            </div>
          </div>
        </div>
      </div>

      <section className="next">
        <h2>Встанут в цех, когда клиент согласится</h2>
        {waiting.length ? (
          <ul>
            {waiting.map((d: Deal) => {
              const w = slot(s.jobs, workDays(d.fields), now);
              return (
                <li key={d.id}>
                  <a href={`#/deals/${d.id}`}>
                    <span data-morph={d.id}><Pic f={d.fields} /></span>
                    <span><b>{itemTitle(d.fields)}, {d.fields.name ?? 'клиент'}</b><small>{d.offer ? (d.offer.seenAt ? 'клиент смотрит предложение' : 'предложение отправлено') : 'предложение ещё не отправлено'}</small></span>
                    <span className="next-date">готово {date(w.ready, now)}<small>{rub(priceOf(d.fields)!.price)}</small></span>
                    <Icon name="arrow" />
                  </a>
                </li>
              );
            })}
          </ul>
        ) : <p className="empty">Сейчас никто не выбирает. <button type="button" className="link" onClick={() => go('deals')}>Посмотреть сделки</button></p>}
      </section>
    </div>
  );
}
