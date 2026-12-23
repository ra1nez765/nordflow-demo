import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { productById } from '../engine/catalog';
import { check, reduce } from '../engine/crm';
import { missing, parse, type Kind } from '../engine/parse';
import { EXAMPLES, seed } from '../engine/seed';
import { gaps, Logo } from './App';
import { Button, fieldText, fly, Icon, KIND_TITLE, Marked } from './bits';
import { go, newLeadId, useStore } from './store';
import tableC from '../assets/table-c.webp';
import deskC from '../assets/desk-c.webp';
import shelfC from '../assets/shelf-c.webp';
import armchairC from '../assets/armchair-c.webp';
import dresserC from '../assets/dresser-c.webp';
import benchC from '../assets/bench-c.webp';
import bedC from '../assets/bed-c.webp';
import stoolC from '../assets/stool-c.webp';
import floor from '../floor.json';
import tests from '../tests.json';

const STAGE = { table: tableC, desk: deskC, shelf: shelfC, armchair: armchairC, dresser: dresserC, bench: benchC, bed: bedC, stool: stoolC };

const ROWS: Kind[] = ['product', 'material', 'size', 'budget', 'deadline', 'name', 'contact'];
export const TELEGRAM = 'https://t.me/bemanex';
const REPO = 'https://github.com/ra1nez765/nordflow-demo';

export function Cover({ onTour }: { onTour: () => void }) {
  const { act, s } = useStore();
  const [at] = useState(Date.now);
  const examples = useMemo(() => EXAMPLES(at), [at]);
  const calm = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const [pick, setPick] = useState(0);
  const [text, setText] = useState(calm ? examples[0] : '');
  const [typing, setTyping] = useState(!calm);
  const root = useRef<HTMLDivElement>(null);
  const known = useRef<Set<Kind>>(new Set());

  // Пример печатается сам, пока человек не начал писать
  useEffect(() => {
    if (!typing) return;
    const full = examples[pick];
    let n = 0;
    const t = setInterval(() => {
      n = Math.min(full.length, n + 2);
      setText(full.slice(0, n));
      if (n >= full.length) {
        clearInterval(t);
        setTyping(false);
      }
    }, 20);
    return () => clearInterval(t);
  }, [typing, pick, examples]);

  const { fields, marks } = useMemo(() => parse(text, at), [text, at]);
  useEffect(() => {
    const kinds = new Set(marks.map((m) => m.kind));
    const added = [...kinds].filter((k) => !known.current.has(k));
    known.current = kinds;
    if (added.length && root.current) fly(root.current, added);
  }, [marks]);

  const checks = check(fields, at);
  const need = missing(fields);
  const stop = () => {
    if (typing) {
      setTyping(false);
      setText(examples[pick]);
    }
  };
  const another = () => {
    const next = (pick + 1) % examples.length;
    setPick(next);
    known.current = new Set();
    if (calm) setText(examples[next]);
    else {
      setText('');
      setTyping(true);
    }
  };
  const send = () => {
    const id = newLeadId();
    act({ type: 'receive', id, channel: 'site', text });
    if (need.length) {
      go(`inbox/${id}`);
      return;
    }
    act({ type: 'send', leadId: id, separate: true });
    go(s.crmOnline ? `deals/d-${id}` : `inbox/${id}`);
  };

  return (
    <div className="cover">
      <header className="cover-bar">
        <Logo />
        <nav>
          <a href="#/deals">Рабочее место</a>
          <a className="wide" href={REPO} target="_blank" rel="noreferrer">Код и тесты</a>
          <a className="btn btn-main" href={TELEGRAM} target="_blank" rel="noreferrer"><span>Написать<span className="wide"> автору</span></span></a>
        </nav>
      </header>

      <section className="hero" ref={root}>
        <div className="hero-text">
          <h1><span>Клиент пишет как умеет.</span> <span>Менеджер получает готовую заявку</span></h1>
          <p className="lead">Напишите в мебельную мастерскую своими словами. Система найдёт изделие, бюджет, срок и контакт и сверит их с прайсом.</p>
          <div className={`letter ${typing ? 'is-typing' : ''}`}>
            <div className="letter-in">
              <div className="letter-ink" aria-hidden="true"><Marked text={text} at={at} instant />{'\u200b'}</div>
              <textarea aria-label="Сообщение клиента" value={text} spellCheck={false} maxLength={400} placeholder="Например: нужен стол из дуба, до 90 тысяч, к концу февраля" onPointerDown={stop} onKeyDown={stop} onChange={(e) => { setTyping(false); setText(e.target.value); }} />
            </div>
          </div>
          <div className="hero-actions">
            <Button kind="main" onClick={send} disabled={!text.trim() || typing}>
              {need.length ? 'Открыть заявку' : 'Отправить в\u00a0CRM'} <Icon name="arrow" />
            </Button>
            <Button kind="quiet" onClick={another} disabled={typing}>Другой пример</Button>
          </div>
        </div>

        <div className="hero-stage" style={{ background: fields.product ? floor[fields.product] : '#e8e8ec' }}>
          <AnimatePresence initial={false}>
            {fields.product && (
              <motion.img key={fields.product} src={STAGE[fields.product]} alt={productById(fields.product).title} initial={{ clipPath: 'inset(100% 0 0 0)', scale: 1.08 }} animate={{ clipPath: 'inset(0% 0 0 0)', scale: 1 }} exit={{ opacity: 0.999 }} transition={{ duration: 0.8, ease: [0.7, 0, 0.15, 1] }} />
            )}
          </AnimatePresence>
          <div className="slip" aria-live="off">
            <dl>
              {ROWS.map((k) => {
                const v = fieldText(fields, k, at);
                return (
                  <div key={k} className={v ? 'on' : ''}>
                    <dt data-kind={k}>{KIND_TITLE[k]}</dt>
                    <dd><span data-field={k}>{v ?? (k === 'material' || k === 'size' || k === 'name' ? 'не указано' : 'спросим')}</span></dd>
                  </div>
                );
              })}
            </dl>
            <div className="slip-check">
              {checks.length ? checks.map((c) => (
                <p key={c.kind} className={c.ok ? 'ok' : 'bad'}><Icon name={c.ok ? 'check' : 'warn'} size={18} />{c.text}</p>
              )) : <p className="mute">{need.length ? `Не хватает: ${gaps(fields)}` : 'Данных достаточно'}</p>}
            </div>
          </div>
        </div>
      </section>

      <Breaks />

      <section className="made">
        <h2>Что внутри и где границы</h2>
        <div className="made-cols">
          <div>
            <h3>Одна система</h3>
            <p>Входящие, сделки, база знаний, сводка и правила работают на общих данных. Перенесите сделку на доске, и сводка пересчитается.</p>
            <Button icon="play" onClick={onTour}>Показать за минуту</Button>
          </div>
          <div>
            <h3>Проверено кодом</h3>
            <p>{tests.total} автотестов: разбор сумм, дат и телефонов, повторная отправка, сбой CRM, поиск по документам. Они запускаются перед каждой публикацией.</p>
            <a className="btn btn-plain" href={REPO} target="_blank" rel="noreferrer">Посмотреть на GitHub <Icon name="arrow" size={18} /></a>
          </div>
          <div>
            <h3>Чего здесь нет</h3>
            <p>Это демо в браузере: сообщения никуда не уходят, а текст разбирают правила, без языковой модели. Правила понимают не всё, поэтому последнее слово за менеджером.</p>
          </div>
        </div>
      </section>

      <footer className="author">
        <div>
          <h2>Никита Тихомиров</h2>
          <p>Автоматизирую бизнес-процессы с помощью ИИ. Ставлю задачу, веду разработку в Claude Code и Codex, проверяю результат.</p>
        </div>
        <a className="btn btn-main" href={TELEGRAM} target="_blank" rel="noreferrer">Telegram @bemanex</a>
      </footer>
    </div>
  );
}

const LINE = 'Стеллаж, 8 900 555-01-33';
/** Три живые проверки. Каждая работает на том же ядре, что и вся система. */
function Breaks() {
  const [at] = useState(Date.now);
  const [budget, setBudget] = useState(false);
  const [clicks, setClicks] = useState(0);
  const base = useMemo(() => ({ ...seed(at), leads: [], deals: [] }), [at]);
  const [a, doA] = useReducer(reduce, base);
  const [b, doB] = useReducer(reduce, base);
  const text = budget ? `${LINE}, до 50 тысяч` : LINE;
  const f = parse(text, at).fields;
  const waiting = b.leads.filter((l) => l.status === 'queued').length;

  const press = () => {
    setClicks((n) => n + 1);
    doA({ type: 'receive', id: 'a', channel: 'site', text: `${LINE}, 50к`, now: at });
    doA({ type: 'send', leadId: 'a', now: at });
  };
  const drop = () => {
    const id = `b${b.leads.length}`;
    doB({ type: 'receive', id, channel: 'site', text: `Табурет, 15к, client${b.leads.length}@example.com`, now: at });
    doB({ type: 'send', leadId: id, now: at });
  };

  return (
    <section className="breaks">
      <h2>Проверьте места, где заявки обычно теряются</h2>
      <div className="breaks-cols">
        <article>
          <h3>Телефон похож на сумму</h3>
          <p className="sample"><Marked key={text} text={text} at={at} /></p>
          <p className="result"><span>Бюджет</span><b>{fieldText(f, 'budget', at) ?? 'не указан, спросим'}</b></p>
          <Button onClick={() => setBudget((v) => !v)}>{budget ? 'Убрать сумму' : 'Дописать сумму'}</Button>
        </article>
        <article>
          <h3>Кнопку нажали дважды</h3>
          <p className="result big"><span>Нажатий</span><b>{clicks}</b></p>
          <p className="result big"><span>Сделок</span><b>{a.deals.length}</b></p>
          <Button onClick={press}>Взять в работу</Button>
        </article>
        <article>
          <h3>CRM не отвечает</h3>
          <p className="result big"><span>Ждут отправки</span><b>{waiting}</b></p>
          <p className="result big"><span>Дошли</span><b>{b.deals.length}</b></p>
          <div className="row">
            <Button onClick={drop}>Новая заявка</Button>
            <button type="button" role="switch" aria-checked={b.crmOnline} className="crm-switch" onClick={() => doB({ type: 'crm', online: !b.crmOnline, now: at })}><i /><span>{b.crmOnline ? 'CRM на связи' : 'CRM отключена'}</span></button>
          </div>
        </article>
      </div>
    </section>
  );
}
