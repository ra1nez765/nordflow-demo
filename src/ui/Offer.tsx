import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { MATERIALS, productById, quote } from '../engine/catalog';
import { itemTitle, priceOf, type Deal } from '../engine/crm';
import { date, days, rub } from '../engine/format';
import { DOCS } from '../engine/knowledge';
import { dayStart, jobEnd, MASTERS, progress, slot, workDays } from '../engine/shop';
import { Button, Icon, Roll } from './bits';
import { Stage } from './Stage';
import { go, useMedia, useStore } from './store';

const fact = (doc: string, i: number) => DOCS.find((d) => d.id === doc)!.body[i];

/** Страница, которую открывает клиент. Всё, что он здесь сделает, сразу видно в CRM. */
export function Offer({ deal: d }: { deal: Deal }) {
  const { s, now, act } = useStore();
  const narrow = useMedia('(max-width: 899px)');
  const f = d.fields;
  const p = productById(f.product!);
  const job = s.jobs.find((j) => j.dealId === d.id);
  const w = slot(s.jobs, workDays(f), now);
  const wood = f.material ?? 'oak';
  const price = priceOf(f)!.price;
  const open = !d.lost && d.stage === 'quote' && !d.offer!.acceptedAt;
  const done = d.stage === 'done';

  useEffect(() => act({ type: 'offerSeen', dealId: d.id }), [act, d.id]);

  return (
    <div className={`offer ${p.dark ? 'is-dark' : ''}`}>
      <Stage f={f} progress={job ? Math.max(0.04, progress(job, now)) : undefined} pad={narrow ? { t: 66, b: 24, l: 8, r: 8 } : { t: 110, b: 60, l: 50, r: 50 }}>
        <div className="offer-bar">
          <span>Мастерская NordFlow</span>
          <a className="btn btn-main" href={`#/deals/${d.id}`}><Icon name="back" size={18} />{narrow ? 'В CRM' : 'Вернуться в CRM'}</a>
        </div>
      </Stage>
      <main className="offer-side">
        <p className="offer-hint">Так страницу видит клиент</p>
        <h1>{f.name ? `${f.name}, ` : ''}{itemTitle(f).toLowerCase()}{f.size ? ` ${f.size}` : ''}</h1>

        <AnimatePresence mode="wait" initial={false}>
          {open ? (
            <motion.div key="choose" exit={{ opacity: 0, y: -12 }}>
              <h2>Выберите дерево</h2>
              <div className="woods" role="radiogroup" aria-label="Порода дерева">
                {MATERIALS.map((m) => {
                  const diff = quote(p.id, f.qty ?? 1, m.id).price - price;
                  return (
                    <button key={m.id} type="button" role="radio" aria-checked={m.id === wood} data-wood={m.id} onClick={() => act({ type: 'offerWood', dealId: d.id, material: m.id })}>
                      {m.id === wood && <motion.i layoutId="wood" transition={{ type: 'spring', stiffness: 460, damping: 36 }} />}
                      <u /><b>{m.title}</b><small>{diff ? `${diff > 0 ? '+' : '−'}${rub(Math.abs(diff))}` : 'выбрано'}</small>
                    </button>
                  );
                })}
              </div>
              <p className="offer-price"><Roll value={price} format={rub} /></p>
              <ol className="path">
                <li><b>Сегодня</b><span>Предоплата {rub(price / 2)}, остаток после приёмки</span></li>
                <li><b>{w.start > dayStart(now) ? date(w.start, now) : 'Сразу'}</b><span>{MASTERS[w.master]} начинает работу, это займёт {days(workDays(f))}</span></li>
                <li><b>{date(w.ready, now)}</b><span>{(f.qty ?? 1) > 1 ? 'Всё готово' : 'Готово'}, привезём и соберём{f.deadline !== undefined && w.ready <= f.deadline ? `. Вы просили к ${date(f.deadline, now)}` : ''}</span></li>
              </ol>
              <Button kind="main" className="offer-yes" onClick={() => { act({ type: 'accept', dealId: d.id }); scrollTo({ top: 0 }); }}>Согласен, начинайте</Button>
              <p className="offer-note">Это демо: оплаты нет, согласие попадёт только в CRM этой вкладки.</p>
              <details>
                <summary>Доставка, гарантия и отмена</summary>
                <ul>{[fact('delivery', 0), fact('delivery', 3), fact('warranty', 0), fact('payment', 2)].map((t) => <li key={t}>{t}</li>)}</ul>
              </details>
            </motion.div>
          ) : (
            <motion.div key="made" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}>
              <p className="offer-price">{d.lost ? 'Предложение закрыто' : done ? 'Всё готово' : job ? `Готово ${date(jobEnd(job), now)}` : 'Заказ уточняется'}</p>
              {job && <p className="offer-lead">Заказ принят. {job.start > dayStart(now) ? `${MASTERS[job.master]} начнёт ${date(job.start, now)}` : `${MASTERS[job.master]} уже работает`}. На этой странице видно, сколько сделано: собранные детали готовы, прозрачные впереди.</p>}
              <dl className="bill"><div><dt>{itemTitle(f)}, {MATERIALS.find((m) => m.id === wood)!.title}</dt><dd className="num">{rub(d.sum)}</dd></div></dl>
              <div className="row">
                <Button kind="main" onClick={() => go(`deals/${d.id}`)}>Посмотреть, что изменилось в CRM <Icon name="arrow" /></Button>
                {job && <Button icon="shop" onClick={() => go('shop')}>Место в расписании</Button>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
