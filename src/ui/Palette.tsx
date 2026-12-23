import { useMemo, useState } from 'react';
import { itemTitle, stageTitle } from '../engine/crm';
import { rub } from '../engine/format';
import { Icon, Pic } from './bits';
import { Modal } from './Sheet';
import { go, useStore } from './store';

const PAGES = [['Входящие', 'inbox'], ['Сделки', 'deals'], ['Ответы из документов', 'answers'], ['Сводка', 'summary'], ['Правила', 'rules']];

export function Palette({ onClose }: { onClose: () => void }) {
  const { s } = useStore();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const items = useMemo(() => {
    const w = q.trim().toLowerCase();
    const hit = (...v: (string | undefined)[]) => !w || v.some((x) => x?.toLowerCase().includes(w));
    return [
      ...PAGES.filter(([t]) => hit(t)).map(([t, to]) => ({ to, title: t, sub: 'Раздел', pic: undefined, page: true })),
      ...s.deals.filter((d) => hit(String(d.num), itemTitle(d.fields), d.fields.name, d.fields.contact)).map((d) => ({ to: `deals/${d.id}`, title: `${itemTitle(d.fields)}, ${d.fields.name ?? d.fields.contact ?? 'клиент'}`, sub: `№ ${d.num}, ${d.lost ? 'отказ' : stageTitle(d.stage).toLowerCase()}, ${rub(d.sum)}`, pic: d.fields.product, page: false })),
      ...s.leads.filter((l) => l.status !== 'sent' && hit(l.fields.name, l.fields.contact, itemTitle(l.fields))).map((l) => ({ to: `inbox/${l.id}`, title: `${itemTitle(l.fields)}, ${l.fields.name ?? l.fields.contact ?? 'клиент'}`, sub: 'Заявка', pic: l.fields.product, page: false })),
    ].slice(0, 9);
  }, [q, s]);
  const pick = Math.min(at, items.length - 1);
  const choose = (to: string) => { onClose(); go(to); };
  return (
    <Modal label="Поиск" className="palette" onClose={onClose} from={{ y: -24, x: 0 }}>
      <label className="find"><Icon name="search" /><input data-autofocus value={q} placeholder="Клиент, изделие, номер или раздел" aria-label="Поиск" role="combobox" aria-expanded="true" aria-controls="found" aria-activedescendant={items[pick] && `f${pick}`}
        onChange={(e) => { setQ(e.target.value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(items.length - 1, pick + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, pick - 1)); }
          if (e.key === 'Enter' && items[pick]) choose(items[pick].to);
        }} /></label>
      <ul id="found" role="listbox">
        {items.map((x, i) => (
          <li key={x.to} id={`f${i}`} role="option" aria-selected={i === pick} onPointerMove={() => setAt(i)} onClick={() => choose(x.to)}>
            {x.page ? <span className="pic pic-page"><Icon name="arrow" size={18} /></span> : <Pic id={x.pic} />}
            <span><b>{x.title}</b><small>{x.sub}</small></span>
          </li>
        ))}
        {!items.length && <li className="empty">Ничего не нашлось</li>}
      </ul>
    </Modal>
  );
}
