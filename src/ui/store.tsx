import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { reduce, type Action, type State } from '../engine/crm';
import { INCOMING, seed } from '../engine/seed';

const KEY = 'nordflow-2';

function load(): State {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (Array.isArray(s.leads) && Array.isArray(s.deals) && s.rules) return s;
    }
  } catch {
    /* хранилище недоступно или повреждено: начинаем с чистых данных */
  }
  return seed(Date.now());
}

type Dist<T> = T extends unknown ? Omit<T, 'now'> : never;
export type Do = Dist<Exclude<Action, { type: 'restore' }>>;

export interface Toast { id: number; text: string; undo?: State; link?: { label: string; to: string } }

interface Store {
  s: State;
  now: number;
  act: (a: Do) => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  toasts: Toast[];
  undo: (t: Toast) => void;
  dismiss: (id: number) => void;
  incoming: () => string;
  reset: () => void;
  /** Клиент сейчас «печатает» в этой переписке */
  typing: string | null;
  setTyping: (id: string | null) => void;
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
  }, []);
  const dismiss = useCallback((id: number) => setToasts((l) => l.filter((x) => x.id !== id)), []);
  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++toastId;
    setToasts((l) => [...l.slice(-1), { ...t, id }]);
    setTimeout(() => dismiss(id), 6000);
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
    () => ({ s, now, act, toast, toasts, undo, dismiss, incoming, reset, typing, setTyping }),
    [s, now, act, toast, toasts, undo, dismiss, incoming, reset, typing],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Адрес вида #/deals/d-n3 */
export function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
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
