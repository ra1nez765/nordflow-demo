import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { ask, DOCS, type Answer } from '../engine/knowledge';
import { Button, Icon, Rise } from './bits';
import { newLeadId, useStore } from './store';

const HINTS = ['Сколько стоит кровать?', 'Поднимете на этаж без лифта?', 'Как ухаживать за столом?', 'Что будет, если отменить заказ?', 'Какая погода в Токио?'];

export function Answers() {
  const { act, toast } = useStore();
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState<{ q: string; a: Answer | null; n: number } | null>(() => ({ q: 'Поднимете на этаж без лифта?', a: ask('Поднимете на этаж без лифта?'), n: 0 }));
  const [doc, setDoc] = useState(asked?.a?.doc.id ?? DOCS[0].id);
  const line = useRef<HTMLLIElement>(null);
  const open = DOCS.find((d) => d.id === doc)!;
  const run = (text: string) => {
    if (!text.trim()) return;
    const a = ask(text);
    setAsked((p) => ({ q: text.trim(), a, n: (p?.n ?? 0) + 1 }));
    if (a) setDoc(a.doc.id);
    setQ('');
  };
  useEffect(() => {
    if (asked?.n) line.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [asked]);

  return (
    <div className="answers">
      <section className="ask">
        <h1>Ответы из документов</h1>
        <p className="lead">Система отвечает дословной цитатой и показывает, откуда она. Если ответа в документах нет, она так и скажет, а вопрос можно передать менеджеру.</p>
        <form onSubmit={(e) => { e.preventDefault(); run(q); }}>
          <input aria-label="Вопрос" value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} placeholder="Спросите о цене, сроках, доставке" />
          <Button kind="main" type="submit" disabled={!q.trim()}>Спросить</Button>
        </form>
        <div className="hints">{HINTS.map((h) => <button key={h} type="button" onClick={() => run(h)}>{h}</button>)}</div>
        {asked && (
          <div aria-live="polite">
            <Rise key={asked.n} className={`answer ${asked.a ? '' : 'none'}`}>
              <p className="answer-q">{asked.q}</p>
              {asked.a ? (
                <>
                  <blockquote><span>{asked.a.text}</span></blockquote>
                  <p className="answer-src"><Icon name="book" size={18} />Документ «{asked.a.doc.title}», пункт {asked.a.para + 1}</p>
                </>
              ) : (
                <>
                  <p className="answer-no">В документах мастерской этого нет</p>
                  <Button onClick={() => { const id = newLeadId(); act({ type: 'receive', id, channel: 'site', text: asked.q }); toast({ text: 'Вопрос передан менеджеру.', link: { label: 'Во входящие', to: `inbox/${id}` } }); setAsked(null); }}>Передать менеджеру</Button>
                </>
              )}
            </Rise>
          </div>
        )}
      </section>
      <section className="docs" aria-label="Документы">
        <div className="docs-tabs" role="tablist">
          {DOCS.map((d) => <button key={d.id} type="button" role="tab" aria-selected={d.id === doc} onClick={() => setDoc(d.id)}>{d.title}</button>)}
        </div>
        <motion.div key={open.id} className="paper" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <h2>{open.title}</h2>
          <ol>
            {open.body.map((t, i) => {
              const hit = asked?.a?.doc.id === open.id && asked.a.para === i;
              return <li key={i} ref={hit ? line : undefined}><span key={hit ? `h${asked!.n}` : 'n'} className={hit ? 'hit' : ''}>{t}</span></li>;
            })}
          </ol>
        </motion.div>
      </section>
    </div>
  );
}
