import { useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, MoveUpRight, MoveDownRight } from 'lucide-react';
import { db, type SetLog } from './db';
import { best, fmt, Heading, LinkRow, signed, Tabs, volume } from './Design';
import { estimate1RMPrecise } from './trainingScience';
import ExerciseProgressView from './ExerciseProgressView';

async function timeline() {
  const [exs, sessions, sets] = await Promise.all([
    db.exercises.toArray(),
    db.sessions.toArray(),
    db.sets.toArray(),
  ]);
  const names = new Map(exs.map((e) => [e.id, e.name]));
  const data = new Map<string, Map<number, SetLog[]>>();
  const ended = new Map(
    sessions.filter((s) => s.finishedAt).map((s) => [s.id!, s.startedAt])
  );
  for (const set of sets) {
    const name = names.get(set.exerciseId);
    if (!name || !ended.has(set.sessionId) || set.type === 'warmup') continue;
    const map = data.get(name) ?? new Map<number, SetLog[]>();
    const rows = map.get(set.sessionId) ?? [];
    rows.push(set);
    map.set(set.sessionId, rows);
    data.set(name, map);
  }
  return Array.from(data, ([name, map]) => ({
    name,
    points: Array.from(map, ([id, rows]) => ({
      id,
      time: ended.get(id)!,
      top: best(rows)!,
      total: volume(rows),
      count: rows.length,
    })).sort((a, b) => a.time - b.time),
  })).sort((a, b) => b.points.length - a.points.length);
}
function Chart({ data }: { data: { time: number; value: number }[] }) {
  const values = data.map((d) => d.value);
  const min = Math.min(...values),
    max = Math.max(...values);
  const step = Math.max(1, Math.ceil((max - min) / 3), Math.round(max / 10));
  const base = Math.max(0, Math.floor((min + max - 3 * step) / 2));
  const points = data.map((d, i) => ({
    x: data.length === 1 ? 210 : 58 + (312 * i) / (data.length - 1),
    y: 149 - (130 * (d.value - base)) / (3 * step),
    ...d,
  }));
  const path = points
    .map(({ x, y }, i) => (i ? 'L' : 'M') + x + ' ' + y)
    .join(' ');
  const firstDate = new Date(points[0].time);
  const sameYear = points.every(
    (p) => new Date(p.time).getFullYear() === firstDate.getFullYear()
  );
  const sameMonth =
    sameYear &&
    points.every((p) => new Date(p.time).getMonth() === firstDate.getMonth());
  const labels = new Set<string>();
  function axis(time: number) {
    const date = new Date(time);
    const text = date
      .toLocaleDateString(
        'pt-BR',
        sameMonth
          ? { day: '2-digit', month: '2-digit' }
          : sameYear
            ? { month: 'short' }
            : { month: 'short', year: '2-digit' }
      )
      .replace('. de ', '/')
      .replace('.', '');
    if (labels.has(text)) return '';
    labels.add(text);
    return text[0].toUpperCase() + text.slice(1);
  }
  return (
    <svg
      className="chart"
      viewBox="0 0 380 186"
      role="img"
      aria-label="Evolução nas últimas sessões em quilos"
    >
      <defs>
        <linearGradient id="shade" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="#ff7019" stopOpacity=".43" />
          <stop offset="1" stopColor="#ff7019" stopOpacity=".015" />
        </linearGradient>
      </defs>
      {[0, 1, 2, 3].map((i) => (
        <g key={i} transform={'translate(0 ' + (149 - (130 * i) / 3) + ')'}>
          <text y={4}>{fmt(base + step * i, 0)} kg</text>
          <path d="M58 0H370" stroke="#57534f" strokeDasharray="4 4" />
        </g>
      ))}
      <path d={path + ' V149 H' + points[0].x + ' Z'} fill="url(#shade)" />
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2.6" />
      {points.map(({ x, y, time }, i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="3" fill="currentColor" />
          {i === points.length - 1 && (
            <circle
              cx={x}
              cy={y}
              r="5"
              fill="white"
              stroke="currentColor"
              strokeWidth="2.5"
              style={{ filter: 'drop-shadow(0 0 5px #ff7427)' }}
            />
          )}
          {(i === 0 ||
            i === points.length - 1 ||
            (i === Math.floor(points.length / 2) && points.length > 3)) && (
            <text
              x={x}
              y="176"
              textAnchor={
                i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'
              }
            >
              {axis(time)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
export default function Evolution({ nav }: { nav: ReactNode }) {
  const [mode, setMode] = useState(0),
    [name, set] = useState(''),
    [detail, open] = useState(false);
  const data = useLiveQuery(timeline, []);
  if (detail)
    return <ExerciseProgressView onBack={() => open(false)} bottomNav={nav} />;
  const current = data?.find((d) => d.name === name) ?? data?.[0];
  const rows = (current?.points ?? []).map((p) => ({
    ...p,
    value: mode === 1 ? p.total : p.top.weight,
  }));
  const last = rows.at(-1),
    delta = last ? last.value - rows[0].value : 0;
  const pct = rows[0]?.value ? (100 * delta) / rows[0].value : null;
  const Arrow = delta < 0 ? MoveDownRight : MoveUpRight;
  return (
    <main className="fit">
      <Heading title="Evolução" />
      <Tabs
        labels={['Força', 'Volume', 'Análise']}
        active={mode}
        onChange={setMode}
      />
      {mode === 2 ? (
        <>
          <LinkRow action={() => (location.hash = '/stats')}>
            Análise geral
          </LinkRow>
          <LinkRow action={() => open(true)}>Força e projeções</LinkRow>
          <LinkRow action={() => (location.hash = '/recovery')}>
            Recuperação muscular
          </LinkRow>
          <LinkRow action={() => (location.hash = '/achievements')}>
            Conquistas
          </LinkRow>
        </>
      ) : current && last ? (
        <>
          <label className="exercise-name">
            {current.name}
            <ChevronDown size={21} />
            <select
              aria-label="Exercício"
              value={current.name}
              onChange={(e) => set(e.target.value)}
            >
              {data?.map((d) => (
                <option key={d.name}>{d.name}</option>
              ))}
            </select>
          </label>
          <div className="headline">
            <b>{fmt(last.value, 2)} kg</b>
            {rows.length > 1 && pct !== null && (
              <strong className="hot">
                {delta !== 0 && <Arrow />}
                {fmt(pct, 0)}%
              </strong>
            )}
          </div>
          <p>
            {mode === 0
              ? last.top.reps +
                (last.top.reps === 1 ? ' repetição' : ' repetições')
              : last.count + ' séries de trabalho'}
          </p>
          <Chart data={rows.slice(-24)} />
          <div className="duo stats">
            <div>
              <b>
                {mode === 0
                  ? fmt(estimate1RMPrecise(last.top.weight, last.top.reps), 0)
                  : fmt(Math.max(...rows.map((r) => r.total)))}{' '}
                kg
              </b>
              <p>{mode === 0 ? '1RM estimado' : 'Maior volume'}</p>
            </div>
            <div>
              <b className="hot">
                {rows.length > 1 ? signed(delta) + ' kg' : '—'}
              </b>
              <p>Progresso</p>
            </div>
          </div>
          <div className="between">
            <h2>Histórico</h2>
            <p>
              {rows.length} {rows.length === 1 ? 'sessão' : 'sessões'}
            </p>
          </div>
          {rows.reverse().map((r) => (
            <div className="log" key={r.id}>
              <time>
                {new Date(r.time).toLocaleDateString('pt-BR', {
                  day: '2-digit',
                  month: 'short',
                  year:
                    new Date(r.time).getFullYear() === new Date().getFullYear()
                      ? undefined
                      : '2-digit',
                })}
              </time>
              {fmt(r.value, 2)} kg {mode === 0 ? ' × ' + r.top.reps : ''}
            </div>
          ))}
        </>
      ) : (
        <p className="empty">
          {data
            ? 'Conclua um treino com séries de trabalho para acompanhar sua evolução.'
            : 'Carregando…'}
        </p>
      )}
      {nav}
    </main>
  );
}
