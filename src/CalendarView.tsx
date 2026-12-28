import { useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Dumbbell, Footprints } from 'lucide-react';
import { db } from './db';
import { dayMonth, localDay } from './dates';
import { groups, group, Heading, minutes, Tabs, fmt } from './Design';
export default function CalendarView({
  initial,
  nav,
}: {
  initial?: string;
  nav: ReactNode;
}) {
  const [date, select] = useState(() =>
    initial ? new Date(initial + 'T12:00:00') : new Date()
  );
  const [year, setYear] = useState(0);
  const y = date.getFullYear(),
    m = date.getMonth();
  const first = new Date(y, m, 1).getDay(),
    length = new Date(y, m + 1, 0).getDate();
  const sessions =
    useLiveQuery(
      () =>
        db.sessions
          .orderBy('startedAt')
          .filter((s) => !!s.finishedAt)
          .toArray(),
      []
    ) ?? [];
  const workouts = useLiveQuery(() => db.workouts.toArray(), []);
  const exs = useLiveQuery(() => db.exercises.toArray(), []);
  const sets = useLiveQuery(() => db.sets.toArray(), []);
  const annual = sessions.filter(
    (s) => new Date(s.startedAt).getFullYear() === y
  );
  const month = (i: number) =>
    annual.filter((s) => new Date(s.startedAt).getMonth() === i);
  const monthly = month(m);
  const days = monthly.map((s) => new Date(s.startedAt).getDate());
  const daily = monthly.filter(
    (s) => localDay(new Date(s.startedAt)) === localDay(date)
  );
  const counts = Array.from({ length: year ? 12 : 8 }, (_, i) =>
    year
      ? month(i).length
      : days.filter((n) => Math.floor(((n - 1) * 8) / length) === i).length
  );
  const total = year ? annual.length : monthly.length;
  function go(delta: number) {
    select(new Date(y + (year ? delta : 0), m + (year ? 0 : delta), 1));
  }
  const label = year
    ? String(y)
    : date
        .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
        .replace(' de ', ' ');
  return (
    <main className="fit agenda">
      <Heading title="Agenda" />
      <Tabs labels={['Mês', 'Ano']} active={year} onChange={setYear} />
      <div className="period">
        <button aria-label="Anterior" onClick={() => go(-1)}>
          <ChevronLeft />
        </button>
        <button onClick={() => select(new Date())}>
          {label[0].toUpperCase() + label.slice(1)}
        </button>
        <button aria-label="Próximo" onClick={() => go(1)}>
          <ChevronRight />
        </button>
      </div>
      {year ? (
        <div className="year">
          {counts.map((n, i) => (
            <button
              key={i}
              onClick={() => {
                select(new Date(y, i, 1));
                setYear(0);
              }}
            >
              {new Date(y, i, 1).toLocaleDateString('pt-BR', {
                month: 'short',
              })}
              <b>{n}</b>
            </button>
          ))}
        </div>
      ) : (
        <div className="calendar">
          {'DSTQQSS'.split('').map((d, i) => (
            <small key={i}>{d}</small>
          ))}
          {Array.from({ length }, (_, i) => i + 1).map((n) => (
            <button
              style={n === 1 ? { gridColumnStart: first + 1 } : undefined}
              key={n}
              aria-pressed={n === date.getDate()}
              onClick={() => select(new Date(y, m, n))}
            >
              <span className={days.includes(n) ? 'trained' : ''}>{n}</span>
            </button>
          ))}
        </div>
      )}
      <div className="between month-count">
        <div>
          <b>
            {total} {total === 1 ? 'treino' : 'treinos'}
          </b>
          <p>Neste {year ? 'ano' : 'mês'}</p>
        </div>
        <div className="bars" aria-hidden="true">
          {counts.map((n, i) => (
            <i
              key={i}
              style={{
                height: n
                  ? Math.max(12, (n * 100) / Math.max(...counts)) + '%'
                  : '3px',
                opacity: n ? 0.42 + (0.58 * i) / (counts.length - 1) : 0.13,
              }}
            />
          ))}
        </div>
      </div>
      {!year && (
        <>
          <h2>{dayMonth(date)}</h2>
          {!daily.length && (
            <p className="empty">Nenhum treino registrado neste dia.</p>
          )}
          {daily.map((s) => {
            const rows = sets?.filter((t) => t.sessionId === s.id) ?? [];
            const exercises =
              exs?.filter((e) => rows.some((r) => r.exerciseId === e.id)) ?? [];
            const name =
              workouts?.find((w) => w.id === s.workoutId)?.name ??
              'Treino removido';
            const cardio = exercises.length
              ? exercises.every((e) => group(e) === 'Cardio')
              : /cardio/i.test(name);
            return (
              <details key={s.id}>
                <summary className="item">
                  {cardio ? <Footprints /> : <Dumbbell />}
                  <div>
                    <strong>{cardio ? 'Cardio' : 'Musculação'}</strong>
                    <p>
                      {name}
                      {exercises.length ? ' · ' + groups(exercises) : ''}
                    </p>
                  </div>
                  <small>{minutes(s) || '< 1'} min</small>
                </summary>
                {exercises.map((e) => (
                  <div key={e.id} className="log">
                    {e.name}
                    <span>
                      {rows
                        .filter((t) => t.exerciseId === e.id)
                        .map((t) => fmt(t.weight) + ' kg × ' + t.reps)
                        .join(', ')}
                    </span>
                  </div>
                ))}
                <p>{s.notes}</p>
              </details>
            );
          })}
        </>
      )}
      {nav}
    </main>
  );
}
