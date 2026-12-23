import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MATERIALS, PRODUCTS, type MaterialId, type ProductId } from '../engine/catalog';
import { CHANNELS, check, draft, itemTitle, neighbour, priceLines, question, twin, type Lead } from '../engine/crm';
import { ask as fromDocs } from '../engine/knowledge';
import { ago, rub, time } from '../engine/format';
import { missing, type Fields, type Kind } from '../engine/parse';
import { gaps } from './App';
import { Button, fieldText, fly, Icon, KIND_TITLE, Marked, Pic } from './bits';
import { Stage } from './Stage';
import { go, useMedia, useStore } from './store';

const ROWS: Kind[] = ['product', 'material', 'size', 'budget', 'deadline', 'name', 'contact'];

function State({ lead }: { lead: Lead }) {
  const { s } = useStore();
  if (lead.status === 'sent') return <span className="tag tag-done">Сделка № {s.deals.find((d) => d.id === lead.dealId)?.num}</span>;
  if (lead.status === 'queued') return <span className="tag tag-wait">Ждёт CRM</span>;
  if (lead.status === 'asked') return <span className="tag tag-wait">Ждём ответа</span>;
  const g = gaps(lead.fields);
  const same = s.rules.dedupe ? twin(s, lead) : undefined;
  if (same) return <span className="tag tag-ready">К сделке № {same.num}</span>;
  return g ? <span className="tag tag-gap">Нет: {g}</span> : <span className="tag tag-ready">Можно брать</span>;
}

export function Inbox({ id }: { id?: string }) {
  const { s, now, incoming } = useStore();
  const narrow = useMedia('(max-width: 899px)');
  const leads = useMemo(() => {
    const last = (l: Lead) => l.messages.at(-1)!.at;
    return [...s.leads].sort((a, b) => Number(a.status === 'sent') - Number(b.status === 'sent') || last(b) - last(a));
  }, [s.leads]);
  const lead = s.leads.find((l) => l.id === id) ?? (narrow ? undefined : leads[0]);

  return (
    <div className={`inbox ${lead && narrow ? 'is-open' : ''}`}>
      {(!narrow || !lead) && (
        <section className="threads" aria-label="Заявки">
          <div className="threads-head">
            <h1>Входящие</h1>
            <Button icon="plus" onClick={() => go(`inbox/${incoming()}`)}>Новое сообщение</Button>
          </div>
          <ul>
            <AnimatePresence initial={false}>
              {leads.map((l, i) => (
                <motion.li key={l.id} data-group={i === 0 && l.status !== 'sent' ? 'Ждут решения' : l.status === 'sent' && leads[i - 1]?.status !== 'sent' ? 'Уже в сделках' : undefined} layout="position" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <a href={`#/inbox/${l.id}`} aria-current={l.id === lead?.id ? 'true' : undefined}>
                    <Pic f={l.fields} />
                    <span className="t-main">
                      <span className="t-top"><b>{l.fields.name ?? l.fields.contact ?? 'Без имени'}</b><time>{ago(l.messages.at(-1)!.at, now)}</time></span>
                      <span className="t-text">{l.messages.filter((m) => m.from === 'client').at(-1)?.text}</span>
                      <State lead={l} />
                    </span>
                  </a>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}
      {lead && <Thread key={lead.id} lead={lead} narrow={narrow} />}
    </div>
  );
}

function Thread({ lead, narrow }: { lead: Lead; narrow: boolean }) {
  const { s, now, act, toast, typing, compose, setCompose } = useStore();
  const [bill, setBill] = useState(false);
  const [hot, setHot] = useState<Kind | null>(null);
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(compose?.leadId === lead.id ? compose.text : '');
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [slip, setSlip] = useState(360);
  // Предмет занимает всё место над карточкой, какой бы высоты она ни была
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const see = new ResizeObserver(() => setSlip(el.offsetHeight));
    see.observe(el);
    setSlip(el.offsetHeight);
    return () => see.disconnect();
  }, []);
  const end = useRef<HTMLDivElement>(null);
  const clientCount = lead.messages.filter((m) => m.from === 'client').length;

  useEffect(() => {
    const t = setTimeout(() => root.current && lead.status !== 'sent' && fly(root.current), 120);
    return () => clearTimeout(t);
    // только при открытии и после нового ответа клиента
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id, clientCount]);
  const count = useRef(lead.messages.length);
  useEffect(() => {
    if (count.current !== lead.messages.length) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    count.current = lead.messages.length;
  }, [lead.messages.length, typing]);

  useEffect(() => { if (compose) setCompose(null); }, [compose, setCompose]);

  const need = missing(lead.fields);
  const same = lead.status === 'new' && s.rules.dedupe ? twin(s, lead) : undefined;
  const other = lead.status === 'new' && s.rules.dedupe ? neighbour(s, lead) : undefined;
  const checks = check(lead.fields, now, s.jobs);
  const ask = question(lead.fields);
  const last = lead.messages.filter((m) => m.from === 'client').at(-1)!.text;
  const asked = last.split(/(?<=[.!?])\s/).find((x) => x.includes('?'));
  const quote = asked ? fromDocs(asked) : null;
  const send = (separate = false) => {
    act({ type: 'send', leadId: lead.id, separate });
    if (!s.crmOnline) toast({ text: 'CRM не отвечает. Заявка сохранена и уйдёт сама.' });
    else if (same && !separate) toast({ text: `Данные добавлены в сделку № ${same.num}.`, link: { label: 'Открыть', to: `deals/${same.id}` } });
    else toast({ text: 'Сделка создана.', link: { label: 'Открыть', to: `deals/d-${lead.id}` } });
  };
  const say = () => {
    if (!text.trim()) return;
    act({ type: 'say', leadId: lead.id, text });
    setText('');
  };
  const asClient = lead.status === 'asked' && !lead.reply;

  return (
    <div className="thread" ref={root}>
      <section className="talk" aria-label="Переписка">
        <header>
          {narrow && <a className="round" href="#/inbox" aria-label="К списку"><Icon name="back" /></a>}
          <div>
            <h2>{lead.fields.name ?? lead.fields.contact ?? 'Новый клиент'}</h2>
            <p>{CHANNELS[lead.channel]}, {ago(lead.messages[0].at, now)}</p>
          </div>
        </header>
        <div className="messages">
          {lead.messages.map((m, i) => (
            <motion.div key={i} className={`msg msg-${m.from}`} initial={i ? { opacity: 0, y: 14 } : false} animate={{ opacity: 1, y: 0 }}>
              <p>{m.from === 'client' ? <Marked text={m.text} at={m.at} hot={hot} onHot={setHot} /> : m.text}{m.offer && <a className="btn btn-light" href={`#/offer/${m.offer}`}>Открыть глазами клиента <Icon name="eye" size={18} /></a>}</p>
              <small>{m.from === 'auto' ? 'Отправлено правилом, ' : ''}{time(m.at)}</small>
            </motion.div>
          ))}
          {typing === lead.id && <div className="msg msg-client dots" aria-label="Клиент печатает"><i /><i /><i /></div>}
          <div ref={end} />
        </div>
        <form className="composer" onSubmit={(e) => { e.preventDefault(); if (asClient) { if (text.trim()) { act({ type: 'client', leadId: lead.id, text }); setText(''); } } else say(); }}>
          <label className="sr" htmlFor="reply">Ответ клиенту</label>
          <textarea id="reply" rows={text.length > 90 ? 4 : 2} value={text} onChange={(e) => setText(e.target.value)} placeholder={asClient ? 'Ответьте за клиента, например: до 90 тысяч, к 1 марта' : 'Ответ клиенту'} />
          <div className="row">
            {!asClient && <Button kind="quiet" icon="edit" onClick={() => setText(draft(lead.fields, now, s.jobs))}>Черновик по прайсу</Button>}
            {!asClient && quote && <Button kind="quiet" icon="book" title={quote.text} onClick={() => setText((v) => `${v ? `${v} ` : ''}${quote.text}`)}>Ответ из документов</Button>}
            <Button type="submit" disabled={!text.trim()}>{asClient ? 'Ответить за клиента' : 'Отправить'}</Button>
          </div>
        </form>
      </section>

      <Stage f={lead.fields} className="request" pad={narrow ? { t: 14, b: 30, l: 14, r: 14 } : { t: 22, b: slip + 34, l: 18, r: 18 }}>
        <div className="request-body" ref={card} role="group" aria-label="Заявка">
          <div className="request-head">
            <h2>{itemTitle(lead.fields)}</h2>
            {lead.status !== 'sent' && <Button kind="quiet" onClick={() => setEdit((v) => !v)}>{edit ? 'Готово' : 'Исправить'}</Button>}
          </div>
          {edit && lead.status !== 'sent' ? (
            <EditFields fields={lead.fields} onChange={(patch) => act({ type: 'edit', leadId: lead.id, patch })} />
          ) : (
            <dl className="fields">
              {ROWS.map((k) => {
                const v = fieldText(lead.fields, k, now);
                return (
                  <div key={k} className={`${v ? 'on' : ''} ${hot === k ? 'hot' : ''}`} onPointerEnter={() => setHot(k)} onPointerLeave={() => setHot(null)}>
                    <dt data-kind={k}>{KIND_TITLE[k]}</dt>
                    <dd><span data-field={k}>{v ?? 'не указано'}</span>{lead.locked.includes(k) && <small> исправлено</small>}</dd>
                  </div>
                );
              })}
            </dl>
          )}
          {checks.map((c) => <p key={c.kind} className={`check ${c.ok ? 'ok' : 'bad'}`}><Icon name={c.ok ? 'check' : 'warn'} size={18} /><span>{c.text}{c.kind === 'budget' && <> <button type="button" className="link" aria-expanded={bill} onClick={() => setBill((v) => !v)}>{bill ? 'Свернуть' : 'Из чего цена'}</button></>}</span></p>)}
          {bill && <Bill f={lead.fields} />}
          {same && <p className="check info"><Icon name="retry" size={18} />Контакт уже есть в сделке № {same.num}. Данные добавятся в неё.</p>}
          {other && <p className="check info"><Icon name="retry" size={18} />У клиента уже есть сделка № {other.num}, но изделие другое. Создастся новая.</p>}
          <div className="request-actions">
            {lead.status === 'sent' ? (
              <Button kind="main" onClick={() => go(`deals/${lead.dealId}`)}>Открыть сделку <Icon name="arrow" /></Button>
            ) : lead.status === 'queued' ? (
              <p className="queue"><i className="spin" />Заявка сохранена. Уйдёт, когда CRM ответит.</p>
            ) : (
              <>
                {ask && lead.status === 'new' && <Button kind="main" onClick={() => act({ type: 'ask', leadId: lead.id })}>Уточнить: {gaps(lead.fields)}</Button>}
                <Button kind={need.length ? 'plain' : 'main'} onClick={() => send()} disabled={!lead.fields.contact && !lead.fields.product}>{same ? `Дополнить сделку № ${same.num}` : 'Взять в работу'}</Button>
                {same && <Button kind="quiet" onClick={() => send(true)}>Создать отдельную</Button>}
              </>
            )}
          </div>
        </div>
      </Stage>
    </div>
  );
}

export function Bill({ f }: { f: Fields }) {
  return (
    <motion.dl className="bill" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
      {priceLines(f).map((l) => <div key={l.text}><dt>{l.text}</dt><dd className="num">{l.sum > 0 ? '' : '−'}{rub(Math.abs(l.sum))}</dd></div>)}
      {f.size && <p>Цена за обычный размер. Точную назовём после замера.</p>}
    </motion.dl>
  );
}

const iso = (t?: number) => {
  if (t === undefined) return '';
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function EditFields({ fields, onChange }: { fields: Fields; onChange: (p: Fields) => void }) {
  return (
    <div className="edit">
      <label>Изделие
        <select value={fields.product ?? ''} onChange={(e) => onChange({ product: (e.target.value || undefined) as ProductId, qty: fields.qty ?? 1 })}>
          <option value="">не указано</option>
          {PRODUCTS.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
      </label>
      <label>Количество
        <input type="number" inputMode="numeric" min={1} max={99} value={fields.qty ?? 1} onChange={(e) => onChange({ qty: Math.min(99, Math.max(1, Math.round(Number(e.target.value)) || 1)) })} />
      </label>
      <label>Материал
        <select value={fields.material ?? ''} onChange={(e) => onChange({ material: (e.target.value || undefined) as MaterialId })}>
          <option value="">не указан</option>
          {MATERIALS.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
        </select>
      </label>
      <label>Бюджет, ₽
        <input type="number" inputMode="numeric" min={0} step={1000} value={fields.budget ?? ''} onChange={(e) => onChange({ budget: e.target.value === '' ? undefined : Math.max(0, Math.min(1e8, Number(e.target.value))) })} />
      </label>
      <label>Срок
        <input type="date" value={iso(fields.deadline)} onChange={(e) => { const [y, m, d] = e.target.value.split('-').map(Number); onChange({ deadline: y ? new Date(y, m - 1, d).getTime() : undefined }); }} />
      </label>
      <label>Имя<input value={fields.name ?? ''} maxLength={40} onChange={(e) => onChange({ name: e.target.value || undefined })} /></label>
      <label className="wide">Контакт<input value={fields.contact ?? ''} maxLength={60} onChange={(e) => onChange({ contact: e.target.value || undefined })} /></label>
    </div>
  );
}
