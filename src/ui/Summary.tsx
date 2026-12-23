import { motion } from 'motion/react';
import { useMemo } from 'react';
import { productById } from '../engine/catalog';
import { itemTitle, late, summary } from '../engine/crm';
import { plural, rub, span } from '../engine/format';
import { Icon, Pic, Roll, Strip } from './bits';
import { useStore } from './store';

export function Summary() {
  const { s, now } = useStore();
  const r = useMemo(() => summary(s, now), [s, now]);
  const top = Math.max(1, ...r.byStage.map((x) => x.sum));
  const w = r.waiting.length;
  return (
    <div className="summary">
      <section className="headline">
        <h1><Roll value={r.money} format={rub} /> в {r.open}{'\u00a0'}{plural(r.open, 'открытой сделке', 'открытых сделках', 'открытых сделках')}</h1>
        <p className="lead">{w ? `${w} ${plural(w, 'сделка требует', 'сделки требуют', 'сделок требуют')} внимания сегодня.` : 'Просроченных сделок нет.'}</p>
      </section>

      <section className="money">
        <h2>Где сейчас деньги</h2>
        {r.byStage.map((x) => (
          <div key={x.id} className={`money-row ${x.id === 'done' ? 'is-done' : ''}`}>
            <p><b>{x.title}</b><span>{x.count ? <Roll value={x.sum} format={rub} /> : 'пусто'}</span>{x.id === 'done' && <small>не входит в сумму выше</small>}</p>
            <div className="money-bar">
              {s.deals.filter((d) => d.stage === x.id && !d.lost).map((d) => (
                <motion.a layout layoutId={`m-${d.id}`} key={d.id} href={`#/deals/${d.id}`} style={{ width: `${(d.sum / top) * 100}%`, background: d.fields.product ? productById(d.fields.product).color : '#d5d5dc' }} aria-label={`№ ${d.num}, ${itemTitle(d.fields)}, ${rub(d.sum)}`} title={`№ ${d.num}, ${itemTitle(d.fields)}, ${rub(d.sum)}`}>
                  <Strip id={d.fields.product} />
                  <span aria-hidden="true"><b>{d.fields.name ?? itemTitle(d.fields)}</b> {rub(d.sum)}</span>
                </motion.a>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="summary-cols">
        <div>
          <h2>Требуют внимания</h2>
          {w ? (
            <ul className="wait">
              {r.waiting.map((d) => (
                <li key={d.id}><a href={`#/deals/${d.id}`}><Pic id={d.fields.product} /><span><b>{itemTitle(d.fields)}, {d.fields.name ?? 'клиент'}</b><small>{late(d, now)}, стоит {span(now - d.stageSince)}</small></span><Icon name="arrow" /></a></li>
              ))}
            </ul>
          ) : <p className="empty">Всё идёт по графику.</p>}
        </div>
        <div>
          <h2>Откуда приходят заявки</h2>
          {r.byChannel.map((c) => (
            <div key={c.id} className="channel">
              <p><b>{c.title}</b><span>{c.deals} из {c.leads} стали сделками</span></p>
              <div className="track"><motion.i initial={false} animate={{ width: `${(c.leads / Math.max(1, r.leads)) * 100}%` }}><motion.b initial={false} animate={{ width: `${c.leads ? (c.deals / c.leads) * 100 : 0}%` }} /></motion.i></div>
            </div>
          ))}
          <p className="fact"><b>{r.complete} из {r.leads}</b> заявок пришли сразу со всеми данными, без уточнений.</p>
          {r.lost.length > 0 && <p className="fact"><b>Отказы:</b> {r.lost.map((x) => `${x.reason.toLowerCase()} (${x.count})`).join(', ')}.</p>}
        </div>
      </section>
    </div>
  );
}
