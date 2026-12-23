import { flushSync } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { reduce, type Action, type State } from '../engine/crm';
import { INCOMING, seed } from '../engine/seed';

const KEY = 'nordflow-3';

function load(): State {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (Array.isArray(s.leads) && Array.isArray(s.deals) && Array.isArray(s.jobs) && s.rules) return s;
    }
  } catch {
    /* хранилище недоступно или повреждено: начинаем с чистых данных */
  }
  return seed(Date.now());
}

type Dist<T> = T extends unknown ? Omit<T, 'now'> : never;
export type Do = Dist<Exclude<Action, { type: 'restore' }>>;

export interface Toast { id: number; on: string; text: string; undo?: State; link?: { label: string; to: string } }

interface Store {
  s: State;
  now: number;
  act: (a: Do) => void;
  toast: (t: Omit<Toast, 'id' | 'on'>) => void;
  toasts: Toast[];
  undo: (t: Toast) => void;
  dismiss: (id: number) => void;
  incoming: () => string;
  reset: () => void;
  /** Клиент сейчас «печатает» в этой переписке */
  typing: string | null;
  setTyping: (id: string | null) => void;
  /** Текст, который ждёт менеджера в поле ответа этой заявки */
  compose: { leadId: string; text: string } | null;
  setCompose: (c: { leadId: string; text: string } | null) => void;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

let toastId = 0;
let leadSeq = Date.now() % 1e6;
export const newLeadId = () => `u${++leadSeq}`;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, dispatch] = useReducer(reduce, undefined, load);
  const [now, setNow] = useState(Date.now);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [typing, setTyping] = useState<string | null>(null);
  const [compose, setCompose] = useState<{ leadId: string; text: string } | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* без хранилища демо работает до перезагрузки */
    }
  }, [s]);

  const act = useCallback((a: Do) => {
    const t = Date.now();
    setNow(t);
    dispatch({ ...a, now: t } as Action);
    // Отмена возвращает прежнее состояние целиком, поэтому после нового действия она уже небезопасна
    setToasts((l) => (l.some((x) => x.undo) ? l.filter((x) => !x.undo) : l));
  }, []);
  const dismiss = useCallback((id: number) => setToasts((l) => l.filter((x) => x.id !== id)), []);
  const toast = useCallback((t: Omit<Toast, 'id' | 'on'>) => {
    const id = ++toastId;
    // Одно уведомление за раз: стопка закрывала бы кнопки на телефоне
    setToasts([{ ...t, id, on: location.hash }]);
    setTimeout(() => dismiss(id), innerWidth < 900 ? 4500 : 6000);
  }, [dismiss]);
  const undo = useCallback((t: Toast) => {
    if (t.undo) dispatch({ type: 'restore', state: t.undo });
    dismiss(t.id);
  }, [dismiss]);
  const incoming = useCallback(() => {
    const list = INCOMING(Date.now());
    const m = list[seq.current++ % list.length];
    const id = newLeadId();
    act({ type: 'receive', id, ...m });
    return id;
  }, [act]);
  const reset = useCallback(() => {
    setToasts([]);
    setTyping(null);
    dispatch({ type: 'restore', state: seed(Date.now()) });
  }, []);

  const value = useMemo(
    () => ({ s, now, act, toast, toasts, undo, dismiss, incoming, reset, typing, setTyping, compose, setCompose }),
    [s, now, act, toast, toasts, undo, dismiss, incoming, reset, typing, compose],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Какой элемент превратится в сцену: картинка, по которой нажали, или сцена прежнего экрана. */
let origin: HTMLElement | null = null;
addEventListener('click', (e) => {
  origin = (e.target as Element).closest?.('a, button, tr, article')?.querySelector<HTMLElement>('[data-morph]') ?? null;
}, true);

/** Проверочный WebKit падал, когда снимал экран с внутренней прокруткой. Поэтому в Safari новый экран просто мягко появляется. */
const WEBKIT = /AppleWebKit/.test(navigator.userAgent) && !/Chrom|Edg|Android/.test(navigator.userAgent);

/** Адрес вида #/deals/d-n3. Экраны сменяются через View Transitions: картинка сделки разворачивается в сцену и обратно. */
export function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const [route, setRoute] = useState(read);
  const was = useRef(route);
  useEffect(() => {
    const on = () => {
      const next = read();
      const old = was.current;
      was.current = next;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const chat = old[0] === next[0] && old[0] === 'inbox';
      if (WEBKIT || !document.startViewTransition || calm || document.hidden || chat) {
        flushSync(() => setRoute(next));
        if (!calm && !chat) document.querySelector('main')?.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 340, easing: 'cubic-bezier(.2, .8, .2, 1)' });
        origin = null;
        return;
      }
      const from = origin?.isConnected ? origin : document.querySelector<HTMLElement>('.stage');
      origin = null;
      if (from) from.style.viewTransitionName = 'stage';
      let to: HTMLElement | null = null;
      const move = document.startViewTransition(() => {
        flushSync(() => setRoute(next));
        if (from) from.style.viewTransitionName = '';
        to = document.querySelector<HTMLElement>('.stage') ?? (old[1] ? document.querySelector<HTMLElement>(`[data-morph="${CSS.escape(old[1])}"]`) : null);
        if (to && from) to.style.viewTransitionName = 'stage';
      });
      const clean = () => { if (to) to.style.viewTransitionName = ''; };
      move.finished.then(clean, clean);
      move.ready.catch(() => {});
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return route;
}
export const go = (to: string) => {
  location.hash = `#/${to}`;
};
export function useMedia(q: string) {
  const [on, set] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => set(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [q]);
  return on;
}
