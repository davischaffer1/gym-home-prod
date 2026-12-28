import {
  Play,
  Pause,
  NotebookPen,
  ArrowLeft,
  ArrowRight,
  Trophy,
  Target,
  Pencil,
  Check,
  RefreshCw,
  Minus,
  Plus,
  Tag,
  Timer,
  ChevronDown,
  Trash2,
} from 'lucide-react';
import { best, fmt, photo } from './Design';
import { useSwipe } from './useSwipe';
import { Modal } from './ui';
import SessionSummary from './SessionSummary';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Exercise, type SetType } from './db';
import RestTimer from './RestTimer';
import PRModal from './PRModal';
import {
  saveActiveSession,
  getActiveSession,
  clearActiveSession,
} from './activeSession';
import {
  updateActiveSessionNotification,
  clearActiveSessionNotification,
  showPRNotification,
  showRestStartNotification,
  listenToNotificationActions,
} from './richNotifications';
import {
  analyzeExerciseProgress,
  detectPlateau,
  suggestLoadIncrement,
  analyzeRIRForNextSet,
  predict1RM,
  detectLatentPR,
} from './trainingScience';

import { playPRSound, playSetSound, vibrate } from './sound';
interface Props {
  workoutId: number;
  onFinish: () => void;
  onRepeat?: () => void;
}

export default function SessionView({ workoutId, onFinish, onRepeat }: Props) {
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const [restSeconds, setRestSeconds] = useState<number | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(0);
  // Reinicia o RestTimer a cada série: o componente é remontado com `key`.
  const [restSeq, setRestSeq] = useState(0);
  const [restAdjust, setRestAdjust] = useState(0);

  // PR celebration
  const [prCelebration, setPrCelebration] = useState<{
    exerciseName: string;
    weight: number;
    reps: number;
    estimated1RM: number;
    previousPR: number;
  } | null>(null);

  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    async function open() {
      // O StrictMode desmonta a primeira instância antes de gravarmos a sessão.
      await Promise.resolve();
      if (cancelled) return;
      const activeId = getActiveSession();
      const active = activeId ? await db.sessions.get(activeId) : undefined;
      if (cancelled) return;
      if (active && !active.finishedAt && active.workoutId !== workoutId) {
        alert('Retome e encerre o treino em andamento antes de iniciar outro.');
        onFinish();
        return;
      }
      const id = await db.transaction('rw', db.sessions, async () => {
        const saved = getActiveSession();
        const current = saved ? await db.sessions.get(saved) : undefined;
        if (current && !current.finishedAt) {
          if (current.workoutId !== workoutId)
            throw Error('Outro treino em andamento');
          return current.id!;
        }
        return db.sessions.add({ workoutId, startedAt: Date.now() });
      });
      saveActiveSession(id);
      if (!cancelled) {
        setSessionId(id);
        try {
          const idx = Number(localStorage.getItem('gym.exercise.' + id));
          if (Number.isInteger(idx) && idx > 0) setCurrentExerciseIndex(idx);
        } catch {}
      }
    }
    open().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [workoutId]);
  const workout = useLiveQuery(() => db.workouts.get(workoutId), [workoutId]);
  const exercises = useLiveQuery(
    () => db.exercises.where('workoutId').equals(workoutId).sortBy('order'),
    [workoutId]
  );
  const session = useLiveQuery(
    () => (sessionId ? db.sessions.get(sessionId) : undefined),
    [sessionId]
  );
  const profile = useLiveQuery(() => db.profile.toCollection().first(), []);

  useEffect(() => {
    if (!session || session.finishedAt || finished) return;
    const notify = () =>
      updateActiveSessionNotification(
        workout?.name ?? 'Treino',
        session.startedAt + (session.totalPausedMs ?? 0)
      );
    if (session.pausedAt) {
      void clearActiveSessionNotification();
      return;
    }
    void notify();
    const timer = setInterval(notify, 60000);
    return () => clearInterval(timer);
  }, [session, workout, finished]);
  const index = Math.min(
    currentExerciseIndex,
    Math.max(0, (exercises?.length ?? 1) - 1)
  );
  function go(i: number) {
    if (!sessionId || !exercises?.[i]) return;
    setCurrentExerciseIndex(i);
    try {
      localStorage.setItem('gym.exercise.' + sessionId, String(i));
    } catch {}
    window.scrollTo(0, 0);
  }
  useSwipe({
    enabled: !showNotes && !finished && !prCelebration,
    onSwipeLeft: () => go(index + 1),
    onSwipeRight: () => go(index - 1),
  });
  /**
   * Encerra a sessão de forma segura: grava `finishedAt` (somando o tempo em
   * pausa) e SÓ DEPOIS limpa a sessão ativa. Antes era o contrário — se o
   * update falhasse, o treino ficava aberto para sempre e fora do histórico.
   * Devolve true se realmente encerrou.
   */
  async function closeSession({ ask = true }: { ask?: boolean } = {}) {
    if (!sessionId || !session || session.finishedAt) return false;

    if (
      ask &&
      !window.confirm(
        'Encerrar o treino? As séries já registradas ficam salvas.'
      )
    ) {
      return false;
    }

    const now = Date.now();
    const pausedMs =
      (session.totalPausedMs ?? 0) +
      (session.pausedAt ? Math.max(0, now - session.pausedAt) : 0);

    try {
      await db.sessions.update(sessionId, {
        finishedAt: now,
        pausedAt: undefined,
        totalPausedMs: pausedMs,
      });
    } catch (err) {
      console.error('Falha ao encerrar a sessão', err);
      window.alert(
        'Não consegui encerrar agora. Tente novamente — nada foi perdido.'
      );
      return false;
    }

    clearActiveSession();
    void clearActiveSessionNotification();
    try {
      localStorage.removeItem('gym.exercise.' + sessionId);
    } catch {}
    setRestSeconds(null);
    setFinished(true);
    window.scrollTo(0, 0);
    return true;
  }

  function finish() {
    void closeSession();
  }

  useEffect(() => {
    const cleanup = listenToNotificationActions(async (action) => {
      if (action === 'finish' || action === 'finish-session') {
        await closeSession({ ask: false });
      }
      if (action === '+30s') {
        setRestAdjust((n) => n + 1);
      }
      if (action === 'skip') {
        setRestSeconds(null);
      }
    });
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sessionId,
    session?.startedAt,
    session?.finishedAt,
    session?.pausedAt,
    session?.totalPausedMs,
  ]);

  async function togglePause() {
    if (!sessionId || !session) return;
    if (session.pausedAt) {
      const extra = Date.now() - session.pausedAt;
      await db.sessions.update(sessionId, {
        pausedAt: undefined,
        totalPausedMs: (session.totalPausedMs ?? 0) + extra,
      });
    } else {
      await db.sessions.update(sessionId, { pausedAt: Date.now() });
    }
  }

  async function saveNotes() {
    if (!sessionId) return;
    await db.sessions.update(sessionId, { notes: notesDraft });
    setShowNotes(false);
  }

  function handlePR(pr: {
    exerciseName: string;
    weight: number;
    reps: number;
    estimated1RM: number;
    previousPR: number;
  }) {
    playPRSound();
    vibrate([120, 60, 120, 60, 240]);
    setPrCelebration(pr);
  }

  if (failed)
    return (
      <main className="fit">
        <p>Não foi possível abrir o treino.</p>
        <button onClick={onFinish}>Voltar</button>
      </main>
    );
  if (!sessionId || !session || !exercises)
    return <p className="empty">Carregando treino…</p>;
  if (finished || session.finishedAt)
    return (
      <SessionSummary
        sessionId={sessionId}
        onClose={onFinish}
        onRepeat={() => onRepeat?.()}
      />
    );
  const ex = exercises[index];
  return (
    <main className="fit session">
      <div className="controls">
        <ElapsedTime
          startedAt={session.startedAt}
          pausedAt={session.pausedAt}
          totalPausedMs={session.totalPausedMs}
        />
        <button
          aria-label="Notas do treino"
          onClick={() => {
            setNotesDraft(session.notes ?? '');
            setShowNotes(true);
          }}
        >
          <NotebookPen />
        </button>
        <button
          aria-label={session.pausedAt ? 'Retomar' : 'Pausar'}
          onClick={togglePause}
        >
          {session.pausedAt ? (
            <Play fill="currentColor" />
          ) : (
            <Pause fill="currentColor" />
          )}
        </button>
        <button onClick={finish}>Encerrar</button>
      </div>
      {showNotes && (
        <Modal title="Notas do treino" onClose={() => setShowNotes(false)}>
          <div className="editor">
            <textarea
              aria-label="Notas"
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
            />
            <button className="orange" onClick={saveNotes}>
              Salvar
            </button>
          </div>
        </Modal>
      )}
      <div className="steps">
        {exercises.map((exercise, i) => (
          <button
            key={exercise.id}
            aria-label={'Ir para ' + exercise.name}
            aria-pressed={i === index}
            onClick={() => go(i)}
          />
        ))}
      </div>
      {ex ? (
        <>
          <div
            className="exercise-hero"
            style={{
              backgroundImage:
                'linear-gradient(90deg,#070707ed, #07070788 40%,transparent 75%),url(' +
                photo(ex.name, ex) +
                ')',
            }}
          >
            <div>
              <p>
                Exercício {index + 1} de {exercises.length}
              </p>
              <h1>{ex.name}</h1>
              <p>{ex.equipment}</p>
            </div>
            <div className="arrows">
              <button
                aria-label="Exercício anterior"
                disabled={!index}
                onClick={() => go(index - 1)}
              >
                <ArrowLeft />
              </button>
              <button
                aria-label="Próximo exercício"
                disabled={index === exercises.length - 1}
                onClick={() => go(index + 1)}
              >
                <ArrowRight />
              </button>
            </div>
          </div>
          <ExerciseCard
            key={ex.id}
            exercise={ex}
            sessionId={sessionId}
            paused={!!session.pausedAt}
            defaultRest={profile?.restSeconds ?? 90}
            onPR={handlePR}
            onSetAdded={(sec) => {
              if (sec > 0) {
                setRestSeconds(sec);
                setRestSeq((n) => n + 1);
              }
            }}
          />
        </>
      ) : (
        <p>Sem exercícios. Encerre a sessão para editar o treino.</p>
      )}
      {restSeconds !== null && (
        <RestTimer
          key={restSeq}
          seconds={restSeconds}
          adjustSignal={restAdjust}
          onClose={() => setRestSeconds(null)}
        />
      )}

      <PRModal
        open={prCelebration !== null}
        exerciseName={prCelebration?.exerciseName ?? ''}
        weight={prCelebration?.weight ?? 0}
        reps={prCelebration?.reps ?? 0}
        estimated1RM={prCelebration?.estimated1RM ?? 0}
        previousPR={prCelebration?.previousPR}
        onClose={() => setPrCelebration(null)}
      />
    </main>
  );
}
function ElapsedTime({
  startedAt,
  pausedAt,
  totalPausedMs = 0,
}: {
  startedAt: number;
  pausedAt?: number;
  totalPausedMs?: number;
}) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (pausedAt) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [pausedAt]);

  const ref = pausedAt ?? now;
  const elapsedMs = ref - startedAt - totalPausedMs;
  const sec = Math.max(0, Math.floor(elapsedMs / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;

  return (
    <p className="clock">
      <i />
      {m.toString().padStart(2, '0')}:{s.toString().padStart(2, '0')}
    </p>
  );
}

/* ---------- Card de exercício ---------- */
function ExerciseCard({
  exercise,
  sessionId,
  defaultRest,
  onSetAdded,
  paused,
  onPR,
}: {
  exercise: Exercise;
  sessionId: number;
  defaultRest: number;
  onSetAdded: (seconds: number) => void;
  paused: boolean;
  onPR: (pr: {
    exerciseName: string;
    weight: number;
    reps: number;
    estimated1RM: number;
    previousPR: number;
  }) => void;
}) {
  const [reps, setReps] = useState('');
  const [weight, setWeight] = useState('');
  const [type, setType] = useState<SetType>('normal');
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [rpe, setRpe] = useState<number | undefined>(undefined);

  const [tutStart, setTutStart] = useState<number | null>(null);
  const [tutElapsed, setTutElapsed] = useState(0);

  const [editingSetId, setEditingSetId] = useState<number | null>(null);
  const [editReps, setEditReps] = useState('');
  const [editWeight, setEditWeight] = useState('');
  const [editRpe, setEditRpe] = useState<number | undefined>(undefined);

  // Guardas de gravação: evitam série duplicada por duplo toque.
  const savingRef = useRef(false);
  useEffect(() => {
    if (tutStart === null) return;
    if (paused) {
      setTutStart(null);
      return;
    }
    const t = setInterval(() => {
      setTutElapsed(Math.floor((Date.now() - tutStart) / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [tutStart, paused]);

  const history = useLiveQuery(async () => {
    const [rows, finished] = await Promise.all([
      db.sets.where('exerciseId').equals(exercise.id!).toArray(),
      db.sessions.filter((s) => !!s.finishedAt).primaryKeys(),
    ]);
    const ids = new Set(finished);
    return rows
      .filter((s) => s.sessionId !== sessionId && ids.has(s.sessionId))
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [exercise.id, sessionId]);
  const pr = best(history ?? []);
  const setsRaw = useLiveQuery(
    () =>
      db.sets
        .where('sessionId')
        .equals(sessionId)
        .and((s) => s && s.exerciseId === exercise.id!)
        .sortBy('setNumber'),
    [sessionId, exercise.id]
  );

  const allSets = (setsRaw ?? []).filter(
    (s) => s && typeof s.weight === 'number' && typeof s.reps === 'number'
  );

  const totalTut = allSets.reduce((acc, s) => acc + (s.tutSeconds ?? 0), 0);

  const lastSet = allSets.at(-1) ?? history?.at(-1);
  const lastWorking = allSets.filter((x) => x.type !== 'warmup').at(-1);
  const rir =
    exercise.useRIR && exercise.targetRIR !== undefined && lastWorking
      ? analyzeRIRForNextSet(
          lastWorking.weight,
          lastWorking.rpe,
          exercise.targetRIR,
          exercise.name
        )
      : null;
  const latent = detectLatentPR(history ?? [], allSets);
  const summaries = analyzeExerciseProgress(
    history ?? [],
    exercise.id!,
    exercise.targetRepsMin ?? 8,
    exercise.targetRepsMax ?? 12
  );
  const up =
    summaries.length >= 2 &&
    summaries.slice(0, 2).every((s) => s.allSetsHitTop);
  const [memo, setMemo] = useState<string>();
  const [error, report] = useState('');
  const repsValue =
    reps || String(lastSet?.reps ?? exercise.targetRepsMin ?? 1);
  const weightValue = weight || String(lastSet?.weight ?? 0);
  function valid(r: number, w: number) {
    if (!Number.isSafeInteger(r) || r < 1 || !Number.isFinite(w) || w < 0) {
      report('Confira as repetições e a carga.');
      return false;
    }
    report('');
    return true;
  }
  async function addSet() {
    if (savingRef.current || paused || !history || !setsRaw) return;
    const r = Number(repsValue),
      w = Number(weightValue.replace(',', '.'));
    if (!valid(r, w)) return;
    savingRef.current = true;
    const tutSeconds =
      (tutStart ? Math.floor((Date.now() - tutStart) / 1000) : tutElapsed) ||
      undefined;

    try {
      // Transação: o número da série é calculado e gravado de forma atômica,
      // então nem duplo toque no "+" gera duas S3.
      await db.transaction('rw', db.sets, db.sessions, async () => {
        const active = await db.sessions.get(sessionId);
        if (!active || active.finishedAt || active.pausedAt)
          throw Error('Sessão inativa');

        const existing = await db.sets
          .where('sessionId')
          .equals(sessionId)
          .and((s) => s.exerciseId === exercise.id!)
          .toArray();
        const max = existing.reduce((m, s) => Math.max(m, s.setNumber ?? 0), 0);

        await db.sets.add({
          sessionId,
          exerciseId: exercise.id!,
          setNumber: max + 1,
          reps: r,
          weight: w,
          createdAt: Date.now(),
          type,
          tutSeconds,
          note: note.trim() || undefined,
          rpe,
        });
      });
    } catch {
      report('Falha ao salvar a série. Tente novamente.');
      savingRef.current = false;
      return;
    }
    window.setTimeout(() => {
      savingRef.current = false;
    }, 400);
    const bestBefore = Math.max(pr?.weight ?? 0, best(allSets)?.weight ?? 0);
    const isPR = type !== 'warmup' && !!pr && w > bestBefore;
    if (isPR) {
      const oneRM = predict1RM({ weight: w, reps: r, rpe, type });
      if (onPR) {
        onPR({
          exerciseName: exercise.name,
          weight: w,
          reps: r,
          estimated1RM: oneRM?.estimated1RMWithRIR ?? w,
          previousPR: bestBefore,
        });
      }
      showPRNotification(exercise.name, w);
    } else {
      playSetSound();
      vibrate(30);
    }

    // Vibração de RIR correto
    if (
      exercise.useRIR &&
      exercise.targetRIR !== undefined &&
      rpe !== undefined &&
      type !== 'warmup'
    ) {
      const reportedRIR = 10 - rpe;
      if (Math.abs(reportedRIR - exercise.targetRIR) <= 0.5) {
        vibrate(60);
      }
    }

    if (defaultRest > 0)
      void showRestStartNotification(defaultRest, exercise.name);

    setReps('');
    setWeight('');
    setNote('');
    setShowNote(false);
    setRpe(undefined);
    setTutStart(null);
    setTutElapsed(0);
    if (type !== 'myo') setType('normal');

    onSetAdded(defaultRest);
  }

  async function removeSet(id: number) {
    if (id == null) return;
    if (!confirm('Remover essa série?')) return;
    await db.transaction('rw', db.sets, async () => {
      await db.sets.delete(id);
      const rows = await db.sets
        .where('sessionId')
        .equals(sessionId)
        .and((s) => s.exerciseId === exercise.id)
        .sortBy('setNumber');
      await Promise.all(
        rows.map((s, i) => db.sets.update(s.id!, { setNumber: i + 1 }))
      );
    });
    cancelEdit();
  }

  function toggleTut() {
    if (tutStart === null) {
      setTutStart(Date.now() - tutElapsed * 1000);
    } else {
      setTutStart(null);
    }
  }

  function startEditSet(s: {
    id?: number;
    reps: number;
    weight: number;
    rpe?: number;
  }) {
    setEditingSetId(s.id!);
    setEditReps(String(s.reps));
    setEditWeight(String(s.weight));
    setEditRpe(s.rpe);
  }

  async function saveEditSet() {
    if (editingSetId === null) return;
    const r = Number(editReps),
      w = Number(editWeight.replace(',', '.'));
    if (!editWeight.trim() || !valid(r, w)) return;
    await db.sets.update(editingSetId, {
      reps: r,
      weight: w,
      rpe: editRpe,
    });

    setEditingSetId(null);
    setEditReps('');
    setEditWeight('');
    setEditRpe(undefined);
  }

  function cancelEdit() {
    setEditingSetId(null);
    setEditReps('');
    setEditWeight('');
    setEditRpe(undefined);
  }

  const target = exercise.targetSets;
  const range = [
    ...new Set(
      [exercise.targetRepsMin, exercise.targetRepsMax].filter(Boolean)
    ),
  ].join('–');
  const types: Record<SetType, string> = {
    normal: 'Normal',
    warmup: 'Aquec.',
    drop: 'Drop',
    myo: 'Myo',
    restpause: 'R-Pause',
    cluster: 'Cluster',
    failure: 'Falha',
  };
  const count = allSets.filter((s) => s.type !== 'warmup').length;
  const options = (
    <>
      <option value="">RPE</option>
      {Array.from({ length: 19 }, (_, i) => 10 - i / 2).map((n) => (
        <option key={n} value={n}>
          {fmt(n)}
        </option>
      ))}
    </>
  );
  return (
    <>
      <div className="target-line">
        <div>
          <Target />
          {target ? target + (target === 1 ? ' série' : ' séries') : ''}
          {range
            ? (target ? ' de ' : '') + range + ' reps'
            : !target
              ? 'Séries livres'
              : ''}
        </div>
        <div>
          <Trophy />
          {pr ? fmt(pr.weight, 2) + ' kg × ' + pr.reps : '—'}
        </div>
      </div>
      <button className="memo" onClick={() => setMemo(exercise.note ?? '')}>
        <Pencil />
        {exercise.note || 'Adicionar nota ao exercício'}
      </button>
      {memo !== undefined && (
        <Modal title="Nota do exercício" onClose={() => setMemo(undefined)}>
          <div className="editor">
            <textarea
              value={memo}
              aria-label="Nota do exercício"
              onChange={(e) => setMemo(e.target.value)}
            />
            <button
              className="orange"
              onClick={async () => {
                await db.exercises.update(exercise.id!, { note: memo.trim() });
                setMemo(undefined);
              }}
            >
              Salvar
            </button>
          </div>
        </Modal>
      )}
      <div className="sets">
        <div>
          <span>Série</span>
          <span>Reps</span>
          <span>Carga</span>
          <span>RPE</span>
        </div>
        {allSets.map((s, i) => (
          <button
            key={s.id}
            onClick={() => {
              report('');
              startEditSet(s);
            }}
            aria-label={'Editar série ' + (i + 1)}
          >
            <span>{s.type && s.type !== 'normal' ? types[s.type] : i + 1}</span>
            <span>{s.reps}</span>
            <span>{fmt(s.weight, 2)} kg</span>
            <span>{s.rpe ?? '—'}</span>
            <Check />
          </button>
        ))}
      </div>
      {editingSetId !== null && (
        <Modal title="Editar série" onClose={cancelEdit}>
          <div className="editor">
            <label>
              Repetições
              <input
                inputMode="numeric"
                value={editReps}
                onChange={(e) => setEditReps(e.target.value)}
              />
            </label>
            <label>
              Carga (kg)
              <input
                inputMode="decimal"
                value={editWeight}
                onChange={(e) => setEditWeight(e.target.value)}
              />
            </label>
            <select
              aria-label="Editar RPE"
              value={editRpe ?? ''}
              onChange={(e) => setEditRpe(Number(e.target.value) || undefined)}
            >
              {options}
            </select>
            <p>{allSets.find((s) => s.id === editingSetId)?.note}</p>
            <p role="alert">{error}</p>
            <button className="orange" onClick={saveEditSet}>
              Salvar
            </button>
            <button onClick={() => removeSet(editingSetId)}>
              <Trash2 size={18} /> Excluir série
            </button>
          </div>
        </Modal>
      )}
      <div className="between repeat">
        <h2>
          {type === 'warmup'
            ? 'Aquecimento'
            : 'Série ' +
              (count + 1) +
              (target && count < target ? ' de ' + target : '')}
        </h2>
        <button
          disabled={!lastSet}
          onClick={() => {
            if (lastSet) {
              setReps(String(lastSet.reps));
              setWeight(String(lastSet.weight));
              setRpe(lastSet.rpe);
            }
          }}
        >
          <RefreshCw />
          Repetir última
        </button>
      </div>
      <div className="pair">
        <Counter
          label="Repetições"
          value={reps}
          fallback={repsValue}
          change={setReps}
          min={1}
        />
        <Counter
          label="Carga (kg)"
          value={weight}
          fallback={weightValue}
          change={setWeight}
          min={0}
        />
      </div>
      <div className="tools">
        <label>
          <Tag size={16} fill="#f2c58d" color="#f2c58d" />
          {types[type]}
          <ChevronDown />
          <select
            aria-label="Tipo de série"
            value={type}
            onChange={(e) => setType(e.target.value as SetType)}
          >
            {Object.entries(types).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button disabled={paused} onClick={toggleTut} aria-pressed={!!tutStart}>
          <Timer />
          {tutStart || tutElapsed ? tutElapsed + 's' : 'TUT'}
        </button>
        <label>
          {rpe ? fmt(rpe) : 'RPE'}
          <ChevronDown />
          <select
            aria-label="RPE"
            value={rpe ?? ''}
            onChange={(e) => setRpe(Number(e.target.value) || undefined)}
          >
            {options}
          </select>
        </label>
        <button
          aria-label="Nota da série"
          aria-pressed={showNote || !!note}
          onClick={() => setShowNote(!showNote)}
        >
          <NotebookPen />
        </button>
      </div>
      {showNote && (
        <textarea
          className="set-note"
          placeholder="Nota da série"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      )}
      {error && editingSetId === null && <p role="alert">{error}</p>}
      <button
        className="orange register"
        disabled={paused || !history || !setsRaw}
        onClick={addSet}
      >
        <Check />
        {paused ? 'Treino pausado' : 'Registrar série'}
      </button>
      <details className="advice">
        <summary>Detalhes e progressão</summary>
        <p>Tempo sob tensão acumulado · {totalTut} s</p>
        {exercise.useRIR && <p>RIR alvo · {exercise.targetRIR ?? 2}</p>}
        {rir && (
          <button onClick={() => setWeight(String(rir.suggestedWeight))}>
            {rir.reason} Usar {fmt(rir.suggestedWeight)} kg
          </button>
        )}
        {up && (
          <button
            onClick={() =>
              setWeight(
                String(
                  suggestLoadIncrement(exercise.name, summaries[0].maxWeight)
                )
              )
            }
          >
            Aplicar incremento de carga
          </button>
        )}
        {detectPlateau(summaries) && <p>Platô nas últimas sessões</p>}
        {latent && <p>1RM estimado · {fmt(latent.estimated1RM)} kg</p>}
      </details>
    </>
  );
}
function Counter({
  label,
  value,
  change,
  min,
  fallback,
}: {
  label: string;
  value: string;
  change: (s: string) => void;
  min: number;
  fallback: string;
}) {
  const num = Number(fallback.replace(',', '.')) || 0;
  function step(n: number) {
    change(String(Math.max(min, Math.round((num + n) * 100) / 100)));
  }
  return (
    <div className="counter">
      <p>{label}</p>
      <div>
        <button aria-label={'Diminuir ' + label} onClick={() => step(-1)}>
          <Minus />
        </button>
        <input
          aria-label={label}
          inputMode={min ? 'numeric' : 'decimal'}
          placeholder={fallback.replace('.', ',')}
          value={value}
          style={{
            fontSize:
              fallback.length >= 5
                ? '1.3em'
                : fallback.length >= 4
                  ? '1.6em'
                  : undefined,
          }}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const n = e.target.value;
            if ((min ? /^\d{0,4}$/ : /^\d{0,4}([.,]\d{0,2})?$/).test(n))
              change(n);
          }}
        />
        <button aria-label={'Aumentar ' + label} onClick={() => step(1)}>
          <Plus />
        </button>
      </div>
    </div>
  );
}
