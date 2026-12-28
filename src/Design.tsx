import { useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Apple,
  Calendar,
  House,
  TrendingUp,
  UserRound,
  ChevronRight,
} from 'lucide-react';
import { db, type Exercise, type Session, type SetLog } from './db';
import { guessGroupFromName } from './trainingScience';
import { dayMonth, localDay } from './dates';
import type { RouteTab } from './router';
export const fmt = (n: number, decimals = 1) =>
  n.toLocaleString('pt-BR', { maximumFractionDigits: decimals });
export const signed = (n: number) => (n > 0 ? '+' : '') + fmt(n);
export const minutes = (s: Session) =>
  Math.max(
    0,
    Math.round(
      ((s.finishedAt ?? Date.now()) - s.startedAt - (s.totalPausedMs ?? 0)) /
        60000
    )
  );
export const volume = (rows: SetLog[]) =>
  rows.reduce((sum, x) => sum + x.reps * x.weight, 0);
export function best(rows: SetLog[]) {
  return rows
    .filter((x) => x.type !== 'warmup')
    .sort((a, b) => b.weight - a.weight || b.reps - a.reps)[0] as
    SetLog | undefined;
}
export function group(ex: Exercise) {
  return ex.primaryGroup || guessGroupFromName(ex.name);
}
export function groups(exs: Exercise[]) {
  const names = [...new Set(exs.map(group).filter((n) => n !== 'Outros'))];
  return (
    names
      .slice(0, 2)
      .map((n, i) => (i ? n.toLowerCase() : n))
      .join(' e ') ||
    (exs.length === 1 ? '1 exercício' : exs.length + ' exercícios')
  );
}
export function photo(name: string, ex?: Exercise) {
  const key = /limbs|lower|upper|torso/i.test(name)
    ? name
    : name + ' ' + (ex ? group(ex) : '');
  const image = /tr[ií]ceps|testa/i.test(key)
    ? 'gym-1'
    : /rosca|b[ií]ceps/i.test(key)
      ? 'move-0'
      : /costas|remada|puxada/i.test(key)
        ? 'move-1'
        : /ombro|lateral/i.test(key)
          ? 'move-2'
          : /torso|upper|reto|halter/i.test(key)
            ? 'move-3'
            : /pernas|limbs|lower|agachamento/i.test(key)
              ? 'gym-3'
              : /peito|supino/i.test(key)
                ? 'gym-2'
                : 'gym-0';
  return '/images/' + image + '.webp';
}
export function useToday() {
  const [today, set] = useState(() => localDay(new Date()));
  useEffect(() => {
    const check = () => set(localDay(new Date()));
    const t = setInterval(check, 15000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return today;
}
export function Heading({ title }: { title?: string }) {
  const profile = useLiveQuery(() => db.profile.toCollection().first(), []);
  const words = profile?.name?.trim().split(/\s+/).filter(Boolean) ?? [];
  const d = new Date(useToday() + 'T12:00:00');
  const weekday = d
    .toLocaleDateString('pt-BR', { weekday: 'long' })
    .split('-')[0];
  return (
    <header className="heading">
      <div>
        <p>
          {weekday[0].toUpperCase() + weekday.slice(1)}, {dayMonth(d)}
        </p>
        <h1>{title || (words.length ? 'Olá, ' + words[0] : 'Meu treino')}</h1>
      </div>
      <a href="#/profile" aria-label="Perfil" className="avatar">
        {words.length ? (
          words
            .slice(0, 2)
            .map((w) => w[0].toUpperCase())
            .join('')
        ) : (
          <UserRound size={21} />
        )}
      </a>
    </header>
  );
}
export const tabs = [
  ['home', 'Início', House],
  ['evolution', 'Evolução', TrendingUp],
  ['diet', 'Dieta', Apple],
  ['agenda', 'Agenda', Calendar],
] as const;
export function Nav({ tab }: { tab: RouteTab }) {
  return (
    <nav aria-label="Principal" className="dock">
      {tabs.map(([id, label, Icon]) => (
        <a
          key={id}
          href={'#/' + id}
          aria-current={id === tab ? 'page' : undefined}
        >
          <Icon size={22} strokeWidth={1.8} />
          {label}
        </a>
      ))}
    </nav>
  );
}
export function Tabs({
  labels,
  active,
  onChange,
}: {
  labels: string[];
  active: number;
  onChange: (i: number) => void;
}) {
  return (
    <div className="switcher">
      {labels.map((label, i) => (
        <button
          key={label}
          aria-pressed={i === active}
          onClick={() => onChange(i)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
export function LinkRow({
  children,
  action,
}: {
  children: ReactNode;
  action: () => void;
}) {
  return (
    <button className="linkrow" onClick={action}>
      {children}
      <ChevronRight size={19} />
    </button>
  );
}
export function Ring({ value }: { value: number }) {
  return (
    <svg className="score-ring" viewBox="0 0 100 100" aria-hidden="true">
      <circle
        cx="50"
        cy="50"
        r="44"
        fill="none"
        stroke="#302e2c"
        strokeWidth="10"
      />
      <circle
        cx="50"
        cy="50"
        r="44"
        pathLength="100"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="10"
        transform="rotate(-90 50 50)"
        strokeDasharray={Math.min(100, value) + ' 100'}
      />
    </svg>
  );
}
