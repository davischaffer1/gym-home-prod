import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode } from 'react';
import { ChevronRight, Flame, Plus, Play } from 'lucide-react';
import { db, type Workout, type Session } from './db';
import { Heading, LinkRow, Ring, groups, photo, useToday } from './Design';
import { dayMonth, localDay, offset, streak } from './dates';
import { calculateRecoveryByGroup } from './recovery';
import { getActiveSession } from './activeSession';

interface Props {
  workouts: Workout[];
  sessions: Session[];
  start: (id: number) => void;
  editor: (workout: Workout) => ReactNode;
  selected: number | null;
  select: (id: number | null) => void;
  nav: ReactNode;
  agenda: (date: string) => void;
}
export default function Home({
  workouts,
  sessions,
  start,
  editor,
  selected,
  select,
  nav,
  agenda,
}: Props) {
  const key = useToday(),
    today = new Date(key + 'T12:00:00');

  const recovery = useLiveQuery(() => calculateRecoveryByGroup(), [key]);
  const exercises =
    useLiveQuery(() => db.exercises.orderBy('order').toArray(), []) ?? [];
  const activeId = getActiveSession();
  const active = useLiveQuery(
    () => (activeId ? db.sessions.get(activeId) : undefined),
    [activeId]
  );
  const recent = recovery?.filter((r) => r.hoursSince < 72) ?? [];
  const score = recent.length
    ? Math.round(recent.reduce((a, r) => a + r.score, 0) / recent.length)
    : 100;
  const ready = workouts.filter((w) =>
    exercises.some((e) => e.workoutId === w.id)
  );
  const lastIndex = ready.findIndex((w) => w.id === sessions[0]?.workoutId);
  const ongoing =
    active && !active.finishedAt
      ? workouts.find((w) => w.id === active.workoutId)
      : undefined;
  const next =
    ongoing ||
    ready.find((w) => w.id === selected) ||
    (ready.length ? ready[(lastIndex + 1) % ready.length] : workouts[0]);
  const exs = exercises.filter((e) => e.workoutId === next?.id);
  const worked = new Set(sessions.map((s) => localDay(new Date(s.startedAt))));
  function launch() {
    if (!next) {
      location.hash = '/new';
      return;
    }
    if (exs.length || ongoing) {
      start(next.id!);
      return;
    }
    select(next.id!);
    requestAnimationFrame(() =>
      document
        .querySelector('.workout [aria-expanded=true]')
        ?.scrollIntoView({ block: 'start' })
    );
  }
  const chain = streak(
    sessions.map((s) => s.startedAt),
    today
  );
  const monday = offset(today, -((today.getDay() + 6) % 7));
  return (
    <main className="fit">
      <Heading />
      <section className="hero">
        <div className="hero-copy">
          <p>{ongoing ? 'Em andamento' : 'Próximo treino'}</p>
          <h2>{next?.name ?? 'Vamos começar?'}</h2>
          <p>{next ? groups(exs) : 'Monte sua primeira rotina'}</p>
          <button className="orange" onClick={launch}>
            {exs.length || ongoing ? (
              <Play fill="currentColor" size={14} />
            ) : (
              <Plus size={16} />
            )}
            {ongoing
              ? 'Retomar treino'
              : exs.length
                ? 'Iniciar treino'
                : next
                  ? 'Adicionar exercício'
                  : 'Criar treino'}
          </button>
        </div>
      </section>
      <h2>Sua semana</h2>
      <div className="week">
        {'STQQSSD'.split('').map((day, i) => {
          const date = offset(monday, i),
            k = localDay(date);
          return (
            <button
              key={i}
              onClick={() => agenda(k)}
              aria-label={dayMonth(date)}
              aria-current={key === k ? 'date' : undefined}
            >
              <small>{day}</small>
              <span className={worked.has(k) ? 'trained' : ''}>
                {date.getDate()}
              </span>
            </button>
          );
        })}
      </div>
      <div className="duo">
        <a href="#/history">
          <Flame size={43} fill="currentColor" strokeWidth={1.2} />
          <div>
            <b>
              {chain} {chain === 1 ? 'dia' : 'dias'}
            </b>
            <p>Sequência</p>
          </div>
        </a>
        <a href="#/recovery">
          <Ring value={sessions.length ? score : 0} />
          <div>
            <b>{sessions.length && recovery ? score + '%' : '—'}</b>
            <p>Recuperação</p>
          </div>
        </a>
      </div>
      <div className="between">
        <h2>Meus treinos</h2>
        <a className="hot" aria-label="Novo treino" href="#/new">
          <Plus />
        </a>
      </div>
      {workouts.map((w) => (
        <div key={w.id} className="workout">
          <button
            className="item"
            aria-expanded={selected === w.id}
            onClick={() => {
              select(selected === w.id ? null : w.id!);
            }}
          >
            <img
              alt=""
              src={photo(
                w.name,
                exercises.find((e) => e.workoutId === w.id)
              )}
            />
            <strong>{w.name}</strong>
            <ChevronRight size={21} />
          </button>
          {selected === w.id && editor(w)}
        </div>
      ))}
      {!workouts.length && (
        <p className="empty">Seus treinos vão aparecer aqui.</p>
      )}
      <LinkRow action={() => (location.hash = '/achievements')}>
        Conquistas
      </LinkRow>
      <LinkRow action={() => (location.hash = '/history')}>
        Histórico de treinos
      </LinkRow>
      {nav}
    </main>
  );
}
