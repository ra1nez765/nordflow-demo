import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { CHANNELS, itemTitle, payload, type Lead } from '../engine/crm';
import type { Kind } from '../engine/parse';
import { date, rub, time } from '../engine/format';
import { gaps } from './App';
import { Button, Icon, Marked, Roll } from './bits';
import { go, useStore } from './store';

type Node = 'in' | 'parse' | 'ask' | 'twin' | 'crm' | 'senior';
const ORDER: Node[] = ['in', 'parse', 'ask', 'twin', 'crm', 'senior'];

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="toggle" onClick={onClick}><motion.i layout transition={{ type: 'spring', stiffness: 600, damping: 36 }} /></button>;
}

export function Rules() {
  const { s, now, act, incoming } = useStore();
  const [run, setRun] = useState<{ id: string; step: number } | null>(null);
  const lead = run && s.leads.find((l) => l.id === run.id);
  const stopAt = lead ? (gaps(lead.fields) ? 2 : !s.crmOnline ? 4 : 5) : 5;

  // Сообщение идёт по цепочке по-настоящему: на шаге CRM вызывается та же отправка, что и по кнопке
  useEffect(() => {
    if (!run || run.step >= stopAt) return;
    const t = setTimeout(() => {
      const step = run.step + 1;
      if (ORDER[step] === 'crm') act({ type: 'send', leadId: run.id });
      setRun({ ...run, step });
    }, 750);
    return () => clearTimeout(t);
  }, [run, stopAt, act]);

  const state = (n: Node) => (!run ? '' : ORDER.indexOf(n) < run.step ? 'past' : ORDER.indexOf(n) === run.step ? 'now' : '');
  const deal = lead?.dealId ? s.deals.find((d) => d.id === lead.dealId) : undefined;
  const note = (n: Node): string | undefined => {
    if (!lead || !run || ORDER.indexOf(n) > run.step) return undefined;
    const g = gaps(lead.fields);
    switch (n) {
      case 'in': return lead.messages[0].text;
      case 'parse': return `${itemTitle(lead.fields)}, ${lead.fields.budget ? rub(lead.fields.budget) : 'бюджета нет'}`;
      case 'ask': return g ? (lead.status === 'asked' ? `Спросили: ${g}` : `Нет: ${g}. Решает менеджер`) : 'Всё на месте';
      case 'twin': return deal && deal.id !== `d-${lead.id}` ? `Есть сделка № ${deal.num}` : 'Новый клиент';
      case 'crm': return lead.status === 'queued' ? 'Нет связи, ждёт в очереди' : deal ? `Сделка № ${deal.num}` : undefined;
      case 'senior': return deal?.senior ? 'Передана старшему' : 'Обычная сделка';
    }
  };
  const node = (n: Node, title: string, text: string, control?: React.ReactNode, on = true) => (
    <li className={`node ${state(n)} ${on ? '' : 'is-off'}`}>
      <i className="dot">{state(n) === 'past' ? <Icon name="check" size={16} /> : ORDER.indexOf(n) + 1}</i>
      <div className="node-main"><h2>{title}</h2><p>{text}</p>
        <AnimatePresence>{note(n) && <motion.p key={`${run!.id}${n}`} className="node-note" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{note(n)}</motion.p>}</AnimatePresence>
      </div>
      {control}
    </li>
  );
  const busy = !!run && run.step < stopAt;
  // Разобранная заявка справа: последняя пропущенная через цепочку или выбранная вручную
  const [pick, setPick] = useState<string | null>(null);
  const shown = lead ?? s.leads.find((l) => l.id === pick) ?? s.leads[0];
  const first = shown?.messages[0];
  const [hot, setHot] = useState<Kind | null>(null);

  return (
    <div className="rules">
      <section>
        <div className="rules-head"><h1>Путь заявки</h1><Button kind="main" icon="play" disabled={busy} onClick={() => setRun({ id: incoming(), step: 0 })}>Пустить сообщение</Button></div>
        <ol className="flow">
          {node('in', 'Сообщение клиента', 'Telegram, форма на сайте или почта')}
          {node('parse', 'Разбор текста', 'Телефон отделяется раньше суммы, размеры и даты раньше бюджета')}
          {node('ask', 'Уточнить недостающее', 'Система сама спросит о том, чего клиент не написал', <Toggle on={s.rules.askMissing} label="Уточнять автоматически" onClick={() => act({ type: 'rules', patch: { askMissing: !s.rules.askMissing } })} />, s.rules.askMissing)}
          {node('twin', 'Найти знакомый контакт', 'Второе письмо о том же изделии дополнит открытую сделку, а не создаст новую', <Toggle on={s.rules.dedupe} label="Искать знакомый контакт" onClick={() => act({ type: 'rules', patch: { dedupe: !s.rules.dedupe } })} />, s.rules.dedupe)}
          {node('crm', 'Создать сделку', s.crmOnline ? 'Повторная отправка не создаст дубль' : 'CRM отключена, заявки ждут в очереди', <Toggle on={s.crmOnline} label="Связь с CRM" onClick={() => act({ type: 'crm', online: !s.crmOnline })} />, s.crmOnline)}
          {node('senior', 'Крупные сделки старшему', 'Сделку дороже порога сразу увидит старший менеджер', <Toggle on={s.rules.senior} label="Передавать крупные старшему" onClick={() => act({ type: 'rules', patch: { senior: !s.rules.senior } })} />, s.rules.senior)}
        </ol>
        <label className="range">Порог крупной сделки: <b><Roll value={s.rules.seniorFrom} format={rub} /></b>
          <input type="range" min={50000} max={300000} step={10000} value={s.rules.seniorFrom} disabled={!s.rules.senior} onChange={(e) => act({ type: 'rules', patch: { seniorFrom: Number(e.target.value) } })} />
        </label>
        <section className="journal">
        <h2>Журнал</h2>
        <ol>
          <AnimatePresence initial={false}>
            {s.runs.slice(0, 10).map((r, i) => (
              <motion.li key={`${r.at}-${s.runs.length - i}-${r.text}`} layout initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }}>
                <Icon name={r.tone === 'ok' ? 'check' : r.tone === 'wait' ? 'clock' : 'arrow'} size={18} />
                {r.leadId && s.leads.some((l) => l.id === r.leadId) ? <button type="button" className="link" onClick={() => go(`inbox/${r.leadId}`)}>{r.text}</button> : <span>{r.text}</span>}
                <time>{new Date(r.at).toDateString() === new Date(now).toDateString() ? time(r.at) : date(r.at, now)}</time>
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
        </section>
      </section>
      <div className="rules-side">
        {shown && first && (
          <section className="trace" aria-label="Разбор заявки">
            <div className="trace-head">
              <h2>Что система сделала с письмом</h2>
              <label><span className="sr">Заявка</span><select value={shown.id} onChange={(e) => { setRun(null); setPick(e.target.value); }}>{s.leads.map((l) => <option key={l.id} value={l.id}>{l.fields.name ?? l.fields.contact ?? 'Без имени'}, {CHANNELS[l.channel]}</option>)}</select></label>
            </div>
            <p className="trace-text"><Marked key={shown.id} text={first.text} at={first.at} hot={hot} onHot={setHot} /></p>
            <h3>Запрос в CRM</h3>
            <Request lead={shown} hot={hot} onHot={setHot} />
            <p className="trace-note">Ключ одинаков при каждом повторе, поэтому второй такой же запрос сделку не создаст. В демо запрос никуда не уходит.</p>
          </section>
        )}
      </div>
    </div>
  );
}

const KEY: Record<string, Kind> = { name: 'name', contact: 'contact', product: 'product', qty: 'product', material: 'material', size: 'size', budget: 'budget', deadline: 'deadline' };

/** Тело запроса: значение подсвечено тем же цветом, что и слова письма, из которых оно взято. */
function Request({ lead, hot, onHot }: { lead: Lead; hot: Kind | null; onHot: (k: Kind | null) => void }) {
  const { headers, body } = payload(lead);
  return (
    <pre tabIndex={0}><code>
      {`POST /deals\nIdempotency-Key: ${headers['Idempotency-Key']}\n\n`}
      {JSON.stringify(body, null, 2).split('\n').map((line, i) => {
        const [, head, key, value, tail] = /^(\s*"(\w+)": )([^{]*?)(,?)$/.exec(line) ?? [];
        const kind = key && value !== 'null' ? KEY[key] : undefined;
        return <span key={`${lead.id}${i}`}>{kind ? <>{head}<mark data-kind={kind} className={hot === kind ? 'hot' : ''} style={{ animationDelay: `${i * 45}ms` }} onPointerEnter={() => onHot(kind)} onPointerLeave={() => onHot(null)}>{value}</mark>{tail}</> : line}{'\n'}</span>;
      })}
    </code></pre>
  );
}
