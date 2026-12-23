import { LayoutGroup, motion } from 'motion/react';
import { useMemo, useRef, useState } from 'react';
import { CHANNELS, isOpen, itemDetails, itemTitle, late, STAGES, stageTitle, toCsv, type Deal, type StageId } from '../engine/crm';
import { date, rub } from '../engine/format';
import { Button, Icon, photo, Pic, Roll, studioColor } from './bits';
import { go, useMedia, useStore } from './store';
import { progress } from '../engine/shop';

type Sort = 'num' | 'sum' | 'deadline' | 'stage';
const sumOf = (l: Deal[]) => l.reduce((t, d) => t + d.sum, 0);

export function Deals() {
  const { s, now, act, toast } = useStore();
  const narrow = useMedia('(max-width: 899px)');
  const mouse = useMedia('(hover: hover) and (pointer: fine)');
  const [view, setView] = useState<'board' | 'list'>('board');
  const [q, setQ] = useState('');
  const [hot, setHot] = useState(false);
  const [over, setOver] = useState<StageId | null>(null);
  const [stage, setStage] = useState<StageId>('new');
  const [sort, setSort] = useState<[Sort, 1 | -1]>(['num', -1]);
  const board = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);

  const attention = s.deals.filter((d) => late(d, now, s.jobs)).length;
  const list = useMemo(() => {
    const w = q.trim().toLowerCase();
    return s.deals.filter((d) => {
      if (hot && !late(d, now, s.jobs)) return false;
      if (view === 'board' && d.lost) return false;
      return !w || [String(d.num), itemTitle(d.fields), itemDetails(d.fields), d.fields.name, d.fields.contact].some((v) => v?.toLowerCase().includes(w));
    });
  }, [s.deals, q, hot, view, now]);

  const move = (d: Deal, to: StageId) => {
    if (to === d.stage) return;
    const before = s;
    act({ type: 'move', dealId: d.id, stage: to });
    toast({ text: `№ ${d.num}: этап «${stageTitle(to)}»`, undo: before });
  };
  const stageAt = (x: number, y: number) => {
    for (const el of board.current?.querySelectorAll<HTMLElement>('[data-stage]') ?? []) {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top - 60) return el.dataset.stage as StageId;
    }
    return null;
  };
  const csv = () => {
    const url = URL.createObjectURL(new Blob([toCsv(list, now)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nordflow-сделки.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({ text: `Выгружено строк: ${list.length}. В файле то же, что на экране.` });
  };

  const card = (d: Deal) => {
    const why = late(d, now, s.jobs);
    const job = s.jobs.find((j) => j.dealId === d.id);
    const next = STAGES[STAGES.findIndex((x) => x.id === d.stage) + 1];
    return (
      <motion.article
        key={d.id}
        layout
        layoutId={d.id}
        className={`deal ${why ? 'is-late' : ''}`}
        drag={mouse && !narrow}
        dragSnapToOrigin
        dragMomentum={false}
        whileDrag={{ scale: 1.04, rotate: 1.5, zIndex: 30, boxShadow: '0 24px 48px rgba(20,21,26,.28)' }}
        onDragStart={() => { dragged.current = true; }}
        onDrag={(_, p) => { const x = stageAt(p.point.x - scrollX, p.point.y - scrollY); if (x !== over) setOver(x); }}
        onDragEnd={(_, p) => { const x = stageAt(p.point.x - scrollX, p.point.y - scrollY); setOver(null); if (x) move(d, x); setTimeout(() => { dragged.current = false; }, 0); }}
        transition={{ type: 'spring', stiffness: 460, damping: 38 }}
      >
        <a href={`#/deals/${d.id}`} draggable={false} onClick={(e) => { if (dragged.current) e.preventDefault(); }}>
          <span className="deal-pic" data-morph={d.id} style={{ background: studioColor(d.fields.product) }}>
            {d.fields.product && <img src={photo(d.fields.product, d.fields.material)} alt="" draggable={false} decoding="async" />}
            {d.senior && <em><Icon name="star" size={14} />Старшему</em>}
            {job && <i className="deal-done" style={{ width: `${progress(job, now) * 100}%` }} />}
          </span>
          <span className="deal-body">
            <b>{itemTitle(d.fields)}</b>
            <span>{d.fields.name ?? d.fields.contact ?? 'Без имени'}, {itemDetails(d.fields) || 'дерево не выбрано'}</span>
            <span className="deal-foot"><strong>{rub(d.sum)}</strong>{d.fields.deadline !== undefined && <span>к {date(d.fields.deadline, now)}</span>}</span>
            {!why && d.offer && !d.offer.acceptedAt && <span className="wait-ok"><Icon name="eye" size={16} />{d.offer.seenAt ? 'клиент смотрит' : 'предложение у клиента'}</span>}
            {why && <span className="late"><Icon name="clock" size={16} />{why}</span>}
          </span>
        </a>
        {narrow && next && <Button onClick={() => move(d, next.id)}>{`В «${next.title}»`} <Icon name="arrow" size={18} /></Button>}
      </motion.article>
    );
  };

  const head = (key: Sort, title: string) => (
    <th aria-sort={sort[0] === key ? (sort[1] === 1 ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => setSort(([k, dir]) => [key, k === key ? (dir === 1 ? -1 : 1) : 1])}>{title}{sort[0] === key && (sort[1] === 1 ? ' ↑' : ' ↓')}</button>
    </th>
  );
  const sorted = [...list].sort((a, b) => {
    const v = (d: Deal) => (sort[0] === 'deadline' ? (d.fields.deadline ?? Infinity) : sort[0] === 'stage' ? STAGES.findIndex((x) => x.id === d.stage) : d[sort[0]]);
    const [x, y] = [v(a), v(b)];
    return (x < y ? -1 : x > y ? 1 : a.num - b.num) * sort[1];
  });
  const ready = sumOf(s.deals.filter((d) => d.stage === 'done' && !d.lost));

  return (
    <>
      <div className="head">
        <div>
          <h1>Сделки</h1>
          <p>В работе <Roll value={sumOf(s.deals.filter(isOpen))} format={rub} />{ready > 0 && <>, ждёт выдачи <Roll value={ready} format={rub} /></>}</p>
        </div>
        <div className="deals-tools">
          <label className="find"><Icon name="search" size={18} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Клиент или №" aria-label="Поиск по сделкам" /></label>
          <button type="button" className="chip" aria-label={`Требуют внимания: ${attention}`} aria-pressed={hot} onClick={() => setHot((v) => !v)}><Icon name="clock" size={18} /><span className="chip-text">Требуют внимания</span><span className="chip-short">Срочные</span> <b>{attention}</b></button>
          <div className="segment" role="group" aria-label="Вид">
            <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}><Icon name="board" size={18} />Доска</button>
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}><Icon name="list" size={18} />Список</button>
          </div>
          <Button icon="down" onClick={csv} disabled={!list.length}>CSV</Button>
        </div>
      </div>

      {view === 'board' && narrow && (
        <div className="stage-tabs" role="tablist" aria-label="Этапы">
          {STAGES.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={stage === x.id} onClick={() => setStage(x.id)}>{x.title}<b>{list.filter((d) => d.stage === x.id).length}</b></button>
          ))}
        </div>
      )}

      {view === 'board' ? (
        <LayoutGroup>
          <div className="board" ref={board}>
            {STAGES.filter((x) => !narrow || x.id === stage).map((x) => {
              const col = list.filter((d) => d.stage === x.id);
              return (
                <section key={x.id} data-stage={x.id} className={over === x.id ? 'over' : ''} aria-label={x.title}>
                  <header><h2>{x.title}</h2><span>{col.length ? rub(sumOf(col)) : 'пусто'}</span></header>
                  <div className="col">
                    {col.map(card)}
                    {!col.length && <p className="empty">{q || hot ? 'По фильтру ничего нет' : narrow ? 'Здесь пока нет сделок' : 'Перетащите сделку сюда'}</p>}
                  </div>
                </section>
              );
            })}
          </div>
        </LayoutGroup>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr>{head('num', '№')}<th>Изделие</th><th>Клиент</th>{head('sum', 'Сумма')}{head('deadline', 'Срок')}{head('stage', 'Этап')}</tr></thead>
            <tbody>
              {sorted.map((d) => (
                <tr key={d.id} onClick={() => go(`deals/${d.id}`)} className={d.lost ? 'lost' : ''}>
                  <td>{d.num}</td>
                  <td><a href={`#/deals/${d.id}`} onClick={(e) => e.stopPropagation()}><span data-morph={d.id}><Pic f={d.fields} /></span><span><b>{itemTitle(d.fields)}</b><small>{itemDetails(d.fields)}</small></span></a></td>
                  <td>{d.fields.name ?? d.fields.contact}<small>{CHANNELS[d.channel]}</small></td>
                  <td className="num">{rub(d.sum)}</td>
                  <td>{d.fields.deadline !== undefined ? date(d.fields.deadline, now) : 'не указан'}</td>
                  <td>{d.lost ? `Отказ: ${d.lost.toLowerCase()}` : stageTitle(d.stage)}{late(d, now, s.jobs) && <small className="late">{late(d, now, s.jobs)}</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!sorted.length && <p className="empty">Ничего не нашлось. Измените запрос или снимите фильтр.</p>}
        </div>
      )}
    </>
  );
}
