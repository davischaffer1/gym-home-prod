import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Award,
  Box,
  Check,
  ChevronRight,
  Dumbbell,
  Flame,
  Layers,
  MoveUpRight,
  RefreshCw,
  Share,
  Timer,
  Trophy,
} from 'lucide-react';
import { db } from './db';
import { best, fmt, minutes, photo, volume } from './Design';
import { dayMonth } from './dates';
import { calculateWorkoutKcal, estimateSessionMET } from './energyBalance';

async function summary(id: number) {
  const [session, all, exs, profile, sessions] = await Promise.all([
    db.sessions.get(id),
    db.sets.toArray(),
    db.exercises.toArray(),
    db.profile.toCollection().first(),
    db.sessions.toArray(),
  ]);
  if (!session?.finishedAt) return;
  const workout = await db.workouts.get(session.workoutId);
  const rows = all.filter((x) => x.sessionId === id);
  const past = new Set(
    sessions
      .filter(
        (s) => s.finishedAt && s.id !== id && s.startedAt < session.startedAt
      )
      .map((s) => s.id)
  );
  const items = Array.from(new Set(rows.map((x) => x.exerciseId)), (eid) => {
    const ex = exs.find((e) => e.id === eid);
    const logs = rows.filter((x) => x.exerciseId === eid);
    const before = best(
      all.filter((x) => x.exerciseId === eid && past.has(x.sessionId))
    );
    const top = best(logs);
    return {
      eid,
      ex,
      name: ex?.name ?? 'Exercício removido',
      logs,
      top,
      gain: before && top ? top.weight - before.weight : 0,
    };
  });
  const records = items
    .filter((i) => i.gain > 0)
    .sort((a, b) => b.gain - a.gain);
  const duration = minutes(session);
  const kcal =
    profile?.weightKg && rows.length
      ? calculateWorkoutKcal(
          Math.max(1, duration),
          profile.weightKg,
          estimateSessionMET(rows).met
        )
      : null;
  const weight = volume(rows);
  const stats = [
    [Timer, 'Duração', (duration || '< 1') + ' min'],
    [Dumbbell, 'Exercícios', items.length],
    [Layers, 'Séries', rows.length],
    [RefreshCw, 'Repetições', rows.reduce((a, r) => a + r.reps, 0)],
    [
      Box,
      'Volume',
      weight >= 1000 ? fmt(weight / 1000) + ' t' : fmt(weight) + ' kg',
    ],
    [Flame, 'Estimativa', kcal === null ? '—' : fmt(kcal) + ' kcal'],
  ] as const;
  return {
    items,
    records,
    stats,
    label:
      (workout?.name ?? 'Treino') +
      ' · ' +
      dayMonth(new Date(session.startedAt)),
    notes: session.notes,
  };
}
export default function SessionSummary({
  sessionId,
  onClose,
  onRepeat,
}: {
  sessionId: number;
  onClose: () => void;
  onRepeat: () => void;
}) {
  const data = useLiveQuery(() => summary(sessionId), [sessionId]);
  const [show, set] = useState(false),
    [message, notify] = useState('');
  if (!data) return <p className="empty">Calculando…</p>;
  const { label, stats, records, items, notes } = data;
  async function share() {
    const text = [label, ...stats.map(([, name, n]) => name + ' · ' + n)].join(
      '\n'
    );
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        notify('Resumo copiado.');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify(text);
    }
  }
  return (
    <main className="fit result">
      <div className="finish">
        <button aria-label="Compartilhar" onClick={share}>
          <Share />
        </button>
        <div className="medal">
          <Trophy />
        </div>
        <h1>
          Treino
          <br />
          concluído
        </h1>
        <p>{label}</p>
      </div>
      {message && <p role="status">{message}</p>}
      <div className="totals">
        {stats.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon />
            <b>{value}</b>
            <p>{label}</p>
          </div>
        ))}
      </div>
      {records.map((row) => (
        <div className="record" key={row.eid}>
          <Award />
          <div>
            <h2>Recorde pessoal</h2>
            <p>
              {row.name} · {fmt(row.top!.weight, 2)} kg × {row.top!.reps}
            </p>
          </div>
          <strong>+{fmt(row.gain, 2)} kg</strong>
        </div>
      ))}
      <div className="between">
        <h2>Exercícios</h2>
        {items.length > 0 && (
          <button className="hot" onClick={() => set(!show)}>
            {show ? 'Recolher' : 'Ver todos'}
            <MoveUpRight size={17} />
          </button>
        )}
      </div>
      {items.length === 0 && <p className="empty">Nenhuma série registrada.</p>}
      {items.slice(0, show ? undefined : 3).map((row) => (
        <details key={row.eid} open={show}>
          <summary className="item">
            <img src={photo(row.name, row.ex)} alt="" />
            <strong>{row.name}</strong>
            <small>
              {row.logs.length} {row.logs.length === 1 ? 'série' : 'séries'}
            </small>
            <ChevronRight size={18} />
          </summary>
          {row.logs.map((l) => (
            <div className="log" key={l.id}>
              <span>
                {l.setNumber} · {fmt(l.weight, 2)} kg × {l.reps}
              </span>
              <span>
                {l.rpe ? 'RPE ' + fmt(l.rpe) : ''}{' '}
                {l.tutSeconds ? l.tutSeconds + ' s' : ''} {l.note}
              </span>
            </div>
          ))}
        </details>
      ))}
      {notes && <p className="empty">{notes}</p>}
      <div className="pair actions">
        <button onClick={onRepeat}>
          <RefreshCw />
          Refazer
        </button>
        <button className="orange" onClick={onClose}>
          Concluir
          <Check />
        </button>
      </div>
    </main>
  );
}
