import { motion } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';

/** Диалог: держит фокус внутри, закрывается по Escape и возвращает фокус туда, откуда его открыли. */
export function Modal({ label, className, onClose, children, from = { x: 60, y: 0 } }: { label: string; className: string; onClose: () => void; children: ReactNode; from?: { x?: number | string; y?: number | string } }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const el = box.current!;
    (el.querySelector<HTMLElement>('[data-autofocus]') ?? el).focus({ preventScroll: true });
    const gap = innerWidth - document.documentElement.clientWidth;
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.paddingRight = `${gap}px`;
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
      }
      if (e.key !== 'Tab') return;
      const all = [...el.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input,select,textarea')].filter((x) => x.offsetParent);
      const [first, last] = [all[0], all.at(-1)];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', on);
    return () => {
      document.removeEventListener('keydown', on);
      document.documentElement.style.overflow = '';
      document.documentElement.style.paddingRight = '';
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className="modal">
      <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} />
      <motion.div ref={box} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={className} initial={{ ...from, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }} exit={{ ...from, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 40 }}>
        {children}
      </motion.div>
    </div>
  );
}
