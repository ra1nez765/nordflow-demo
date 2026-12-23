const NBSP = '\u00a0';
export const num = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
export const rub = (n: number) => `${num(n)}${NBSP}₽`;

export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  return b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}
export const days = (n: number) => `${n}${NBSP}${plural(n, 'день', 'дня', 'дней')}`;
export const hours = (n: number) => `${n}${NBSP}${plural(n, 'час', 'часа', 'часов')}`;

const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export function date(t: number, now = Date.now()) {
  const d = new Date(t);
  // Год пишем, только если без него можно ошибиться
  const year = Math.abs(t - now) > 300 * 86_400_000 ? ` ${d.getFullYear()}` : '';
  return `${d.getDate()}${NBSP}${MON[d.getMonth()]}${year}`;
}
export const time = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

/** Сколько прошло: «5 минут», «3 часа», «2 дня». */
export function span(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return 'меньше минуты';
  if (m < 60) return `${m}${NBSP}${plural(m, 'минуту', 'минуты', 'минут')}`;
  const h = Math.round(m / 60);
  return h < 48 ? hours(h) : days(Math.round(h / 24));
}
export const ago = (t: number, now: number) => (now - t < 60000 ? 'только что' : `${span(now - t)} назад`);
