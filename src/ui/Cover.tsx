import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { productById } from '../engine/catalog';
import { check, reduce } from '../engine/crm';
import { missing, parse, type Kind } from '../engine/parse';
import { EXAMPLES, seed } from '../engine/seed';
import { gaps, Logo } from './App';
import { Button, fieldText, fly, Icon, KIND_TITLE, Marked } from './bits';
import { Stage } from './Stage';
import { go, newLeadId, useMedia, useStore } from './store';
import cabinet from '../assets/cabinet.webp';
import tests from '../tests.json';

const ROWS: Kind[] = ['product', 'material', 'size', 'budget', 'deadline', 'name', 'contact'];
export const TELEGRAM = 'https://t.me/bemanex';
const REPO = 'https://github.com/ra1nez765/nordflow-demo';
const CABINET = 'https://ra1nez765.github.io/order-cabinet/';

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

  const phone = useMedia('(max-width: 899px)');
  // Пока изделие не названо, сцена помнит прошлое: цвет меняется вместе со словом, а не гаснет
  const [last, setLast] = useState<typeof fields>({ product: 'table' });
  useEffect(() => { if (fields.product) setLast(fields); }, [fields]);
  const item = fields.product ? fields : { product: last.product };
  const slip = useRef<HTMLDivElement>(null);
  const [low, setLow] = useState(210);
  useLayoutEffect(() => {
    const see = new ResizeObserver(() => setLow(slip.current!.offsetHeight));
    see.observe(slip.current!);
    return () => see.disconnect();
  }, []);
  const checks = check(fields, at, s.jobs);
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
      <section style={{ "--low": `${low + 20}px` } as React.CSSProperties} className={`hero ${productById(item.product!).dark ? 'is-dark' : ''}`} ref={root}>
        <Stage f={item} pad={phone ? { t: 10, b: 10, l: 6, r: 6 } : { t: 92, b: low + 44, l: 0, r: 0 }} className="hero-stage" />
        <header className="cover-bar">
          <Logo />
          <nav>
            <a href="#/today">Рабочее место</a>
            <a className="wide" href="#other">Другая работа</a>
            <a className="wide" href={REPO} target="_blank" rel="noreferrer">Код</a>
            <a className="btn btn-main" href={TELEGRAM} target="_blank" rel="noreferrer"><span>Написать<span className="wide"> автору</span></span></a>
          </nav>
        </header>
        <div className="hero-text">
          <h1><span>Клиент пишет как умеет.</span> <span>Система собирает заказ</span></h1>
          <div className={`letter ${typing ? 'is-typing' : ''}`}>
            <p className="letter-hint">Напишите в мебельную мастерскую. Попробуйте «из ореха» или «240 на 100».</p>
            <div className="letter-in">
              <div className="letter-ink" aria-hidden="true"><Marked text={text} at={at} instant />{'\u200b'}</div>
              <textarea aria-label="Сообщение клиента" value={text} spellCheck={false} maxLength={400} placeholder="Например: нужен стол из дуба, до 90 тысяч, к концу февраля" onPointerDown={stop} onKeyDown={stop} onChange={(e) => { setTyping(false); setText(e.target.value); }} />
            </div>
            <div className="hero-actions">
              <Button kind="main" onClick={send} disabled={!text.trim() || typing}>
                {need.length ? 'Открыть заявку' : 'Отправить в\u00a0CRM'} <Icon name="arrow" />
              </Button>
              <Button kind="quiet" onClick={another} disabled={typing}>Другой пример</Button>
            </div>
          </div>
        </div>
          <div className="slip" ref={slip}>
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
      </section>

      <Breaks />

      <section className="made">
        <h2>Одна система от письма до готовой мебели</h2>
        <div className="made-cols">
          <div>
            <h3>Всё связано</h3>
            <p>Клиент согласился на своей странице, и заказ сам встал в расписание цеха. Мастера заняты, и новым клиентам система уже называет другую дату.</p>
            <Button icon="play" onClick={onTour}>Показать за минуту</Button>
          </div>
          <div>
            <h3>Проверено тестами</h3>
            <p>{tests.total} автотестов: разбор сумм и дат, повторная отправка, сбой CRM, расписание. Один из них сам нажимает 18 000 случайных действий и ищет противоречия.</p>
            <a className="btn btn-plain" href={REPO} target="_blank" rel="noreferrer">Посмотреть на GitHub <Icon name="out" size={18} /></a>
          </div>
          <div>
            <h3>Чего здесь нет</h3>
            <p>Это демо в браузере: сообщения никуда не уходят, а текст разбирают правила, без языковой модели. Правила понимают не всё, поэтому последнее слово за менеджером.</p>
          </div>
        </div>
      </section>

      <section className="other" id="other">
        <a href={CABINET} target="_blank" rel="noreferrer" className="other-pic" aria-label="Открыть «Кабинет покупателя»"><img src={cabinet} alt="Кабинет покупателя: заказ показан трубопроводом из деталей" loading="lazy" /></a>
        <div>
          <h2>Кабинет покупателя</h2>
          <p>Тестовое задание со сроком в одни сутки. Покупатель видит, что происходит с его заявкой: каждая позиция заказа стала деталью трубопровода, и линия собирается вместе с заказом.</p>
          <div className="row">
            <a className="btn btn-main" href={CABINET} target="_blank" rel="noreferrer">Открыть работу <Icon name="out" size={18} /></a>
            <a className="btn btn-plain" href="https://github.com/ra1nez765/order-cabinet" target="_blank" rel="noreferrer">Код и описание</a>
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
