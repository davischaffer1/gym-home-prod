import { Nav, tabs } from './Design';
import Home from './Home';
import Evolution from './Evolution';
import { addWorkout } from './workoutFolders';
import { Pencil, Copy, Trash2, FolderInput } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import SessionView from './SessionView';
import HistoryView from './HistoryView';
import ProfileView from './ProfileView';
import DashboardView from './DashboardView';
import ExercisePicker from './ExercisePicker';
import AchievementsView from './AchievementsView';
import CalendarView from './CalendarView';
import RecoveryView from './RecoveryView';
import DietView from './DietView';
import { useSwipe } from './useSwipe';
import { useHashRoute } from './router';
import { getActiveSession, clearActiveSession } from './activeSession';
import { StaggerItem, PunchButton } from './Motion';
import { seedFoodDatabase } from './foodDatabase';
import { AppShell, SectionTitle, Button, Input, Card } from './ui';

type Tab =
  'home' | 'stats' | 'evolution' | 'diet' | 'agenda' | 'profile' | 'new';
const TABS: Tab[] = tabs.map(([id]) => id);

export default function App() {
  const {
    tab,
    subView,
    inSession,
    setTab,
    setSubView,
    setInSession,
    navigate,
  } = useHashRoute();
  const [selectedWorkout, setSelectedWorkout] = useState<number | null>(null);
  const revealWorkout = useRef<number | null>(null);
  const [sessionKey, setSessionKey] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const folders =
    useLiveQuery(
      () => db.workoutFolders.orderBy('id').reverse().toArray(),
      []
    ) ?? [];
  const [folderId, setFolderId] = useState<number>();
  const [creating, setCreating] = useState(false);
  const [workoutName, setWorkoutName] = useState('');
  const [exerciseName, setExerciseName] = useState('');

  const [editingWorkoutId, setEditingWorkoutId] = useState<number | null>(null);
  const [editingWorkoutName, setEditingWorkoutName] = useState('');

  // Seed da base de alimentos
  useEffect(() => {
    seedFoodDatabase(db).then((res) => {
      if (res.seeded) {
        console.log(`🍎 Base de alimentos populada: ${res.count} itens`);
      }
    });
  }, []);

  // Restaura sessão ativa
  useEffect(() => {
    (async () => {
      const activeId = getActiveSession();
      if (!activeId) return;

      const session = await db.sessions.get(activeId);
      if (!session || session.finishedAt) {
        clearActiveSession();
        if (inSession)
          navigate(
            { tab: 'home', subView: null, inSession: false },
            { replace: true }
          );
        return;
      }

      setSelectedWorkout(session.workoutId);
      setInSession(true);
    })();
  }, []);

  useEffect(() => {
    if (inSession && !selectedWorkout && !getActiveSession())
      navigate(
        { tab: 'home', subView: null, inSession: false },
        { replace: true }
      );
  }, [inSession, selectedWorkout, navigate]);

  const workouts = useLiveQuery(async () => {
    const all = await db.workouts.toArray();
    return all.sort((a, b) => b.createdAt - a.createdAt);
  }, []);

  const exercises = useLiveQuery(
    () =>
      selectedWorkout
        ? db.exercises
            .where('workoutId')
            .equals(selectedWorkout)
            .sortBy('order')
        : [],
    [selectedWorkout]
  );

  const sessions = useLiveQuery(async () => {
    const all = await db.sessions
      .filter((s) => s.finishedAt !== undefined)
      .toArray();
    return all.sort((a, b) => b.startedAt - a.startedAt);
  }, []);
  const [agendaDay, setAgendaDay] = useState<string>();
  useEffect(() => {
    window.scrollTo(0, 0);
    setPickerOpen(false);
    if (tab !== 'new') setFolderId(undefined);
    if (tab !== 'agenda') setAgendaDay(undefined);
  }, [tab, subView, inSession, sessionKey]);
  const currentIdx = TABS.indexOf(tab === 'new' ? 'home' : tab);

  useSwipe({
    enabled: !inSession && !subView && TABS.includes(tab) && !pickerOpen,
    onSwipeLeft: () => {
      if (currentIdx < TABS.length - 1) setTab(TABS[currentIdx + 1]);
    },
    onSwipeRight: () => {
      if (currentIdx > 0) setTab(TABS[currentIdx - 1]);
    },
  });

  // ── Ações ──
  async function createWorkout() {
    if (!workoutName.trim() || creating) return;
    setCreating(true);
    try {
      const id = await addWorkout(workoutName.trim(), folderId);
      setWorkoutName('');
      revealWorkout.current = id;
      setSelectedWorkout(id);
      setTab('home');
    } catch (e) {
      alert(
        e instanceof Error ? e.message : 'Não foi possível criar o treino.'
      );
    } finally {
      setCreating(false);
    }
  }

  async function saveWorkoutName(id: number) {
    if (!editingWorkoutName.trim()) {
      setEditingWorkoutId(null);
      return;
    }
    await db.workouts.update(id, { name: editingWorkoutName.trim() });
    setEditingWorkoutId(null);
    setEditingWorkoutName('');
  }

  async function deleteWorkout(id: number) {
    if (!confirm('Apagar esse treino e seus exercícios?')) return;
    if ((await db.sessions.get(getActiveSession() ?? -1))?.workoutId === id)
      return alert('Encerre o treino antes de excluí-lo.');
    await db.transaction('rw', db.exercises, db.workouts, async () => {
      await db.exercises.where('workoutId').equals(id).delete();
      await db.workouts.delete(id);
    });
    if (selectedWorkout === id) setSelectedWorkout(null);
  }

  async function duplicateWorkout(id: number) {
    try {
      const copyId = await db.transaction(
        'rw',
        db.workouts,
        db.exercises,
        async () => {
          const original = await db.workouts.get(id);
          if (!original) throw new Error('Este treino não existe mais.');
          const exercises = await db.exercises
            .where('workoutId')
            .equals(id)
            .sortBy('order');
          const workoutId = await db.workouts.add({
            folderId: original.folderId,
            name: `${original.name} (cópia)`,
            createdAt: Date.now(),
          });
          await db.exercises.bulkAdd(
            exercises.map(({ id: _id, ...exercise }) => ({
              ...exercise,
              workoutId,
            }))
          );
          return workoutId;
        }
      );
      revealWorkout.current = copyId;
      setSelectedWorkout(copyId);
    } catch (e) {
      alert(
        e instanceof Error ? e.message : 'Não foi possível duplicar o treino.'
      );
    }
  }

  async function addExercise() {
    if (!exerciseName.trim() || !selectedWorkout) return;
    const last = await db.exercises
      .where('workoutId')
      .equals(selectedWorkout)
      .sortBy('order');
    const order = (last.at(-1)?.order ?? 0) + 1;
    await db.exercises.add({
      workoutId: selectedWorkout,
      name: exerciseName.trim(),
      order,
      targetSets: 3,
      targetRepsMin: 6,
      targetRepsMax: 9,
      useRIR: true,
      targetRIR: 2,
    });
    setExerciseName('');
  }

  async function addExerciseFromLibrary(
    name: string,
    group?: string,
    equipment?: string
  ) {
    if (!selectedWorkout) return;
    const last = await db.exercises
      .where('workoutId')
      .equals(selectedWorkout)
      .sortBy('order');
    const order = (last.at(-1)?.order ?? 0) + 1;
    await db.exercises.add({
      workoutId: selectedWorkout,
      name,
      order,
      primaryGroup: group,
      equipment,
      targetSets: 3,
      targetRepsMin: 6,
      targetRepsMax: 9,
      useRIR: true,
      targetRIR: 2,
    });
  }

  async function removeExercise(id: number) {
    if (!confirm('Remover esse exercício do treino?')) return;
    await db.exercises.delete(id);
  }

  async function move(id: number, delta: number) {
    if (!exercises) return;
    const copy = [...exercises],
      i = copy.findIndex((x) => x.id === id);
    if (i < 0 || !copy[i + delta]) return;
    copy.splice(i + delta, 0, ...copy.splice(i, 1));
    await db.transaction('rw', db.exercises, async () => {
      await Promise.all(
        copy.map((x, index) => db.exercises.update(x.id!, { order: index + 1 }))
      );
    });
  }
  // Sessão
  if (inSession && selectedWorkout) {
    return (
      <SessionView
        key={sessionKey}
        workoutId={selectedWorkout}
        onFinish={() => {
          navigate(
            { tab: 'home', subView: null, inSession: false },
            { replace: true }
          );
          setSelectedWorkout(null);
        }}
        onRepeat={() => setSessionKey((k) => k + 1)}
      />
    );
  }

  // Sub-telas
  if (subView === 'history')
    return <HistoryView onBack={() => setSubView(null)} />;
  if (subView === 'progress')
    return <DashboardView onBack={() => setSubView(null)} />;
  if (subView === 'achievements')
    return <AchievementsView onBack={() => setSubView(null)} />;
  if (subView === 'recovery')
    return <RecoveryView onBack={() => setSubView(null)} />;

  const bottomNav = <Nav tab={tab} />;
  if (tab === 'home')
    return (
      <>
        <Home
          folders={folders}
          create={(folder) => {
            setFolderId(folder);
            setTab('new');
          }}
          workouts={workouts ?? []}
          sessions={sessions ?? []}
          selected={selectedWorkout}
          select={setSelectedWorkout}
          agenda={(day) => {
            setAgendaDay(day);
            setTab('agenda');
          }}
          start={(id) => {
            setSelectedWorkout(id);
            setInSession(true);
          }}
          nav={bottomNav}
          editor={(w, moveToFolder) => {
            if (editingWorkoutId === w.id) {
              return (
                <Card key={w.id} variant="accent" glow>
                  <div className="flex gap-2">
                    <Input
                      value={editingWorkoutName}
                      onChange={setEditingWorkoutName}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveWorkoutName(w.id!);
                        if (e.key === 'Escape') setEditingWorkoutId(null);
                      }}
                    />
                    <PunchButton
                      onClick={() => saveWorkoutName(w.id!)}
                      className="flex-shrink-0 bg-accent hover:bg-accent-hover text-black px-4 rounded-2xl font-bold"
                    >
                      ✓
                    </PunchButton>
                  </div>
                </Card>
              );
            }

            return (
              <div
                className="py-4 space-y-3 animate-fade-in"
                ref={(node) => {
                  if (!node || revealWorkout.current !== w.id) return;
                  requestAnimationFrame(() => {
                    if (node.isConnected && revealWorkout.current === w.id) {
                      node
                        .closest('.workout')
                        ?.scrollIntoView({ block: 'start' });
                      revealWorkout.current = null;
                    }
                  });
                }}
              >
                <div
                  className={
                    folders.length
                      ? 'grid grid-cols-4 gap-2'
                      : 'grid grid-cols-3 gap-2'
                  }
                >
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEditingWorkoutId(w.id!);
                      setEditingWorkoutName(w.name);
                    }}
                  >
                    <Pencil size={16} aria-label="Renomear" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => duplicateWorkout(w.id!)}
                  >
                    <Copy size={16} aria-label="Duplicar" />
                  </Button>
                  {folders.length > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={moveToFolder}
                    >
                      <FolderInput aria-label="Mover treino" size={18} />
                    </Button>
                  )}
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => deleteWorkout(w.id!)}
                  >
                    <Trash2 size={16} aria-label="Excluir" />
                  </Button>
                </div>

                <div className="flex gap-2">
                  <Input
                    value={exerciseName}
                    onChange={setExerciseName}
                    placeholder="Adicionar exercício..."
                    onKeyDown={(e) => e.key === 'Enter' && addExercise()}
                  />
                  <PunchButton
                    onClick={addExercise}
                    disabled={!exerciseName.trim()}
                    className="flex-shrink-0 bg-white/[0.05] hover:bg-white/[0.08] text-text-1 px-4 rounded-2xl font-bold disabled:opacity-40"
                  >
                    +
                  </PunchButton>
                </div>

                {exercises?.length === 0 && (
                  <p className="text-text-3 text-xs text-center py-3 font-mono-ui uppercase tracking-wider">
                    Nenhum exercício ainda
                  </p>
                )}
                <div className="space-y-2">
                  {exercises?.map((ex, idx) => (
                    <ExerciseItem
                      key={ex.id}
                      ex={ex}
                      isFirst={idx === 0}
                      isLast={idx === exercises.length - 1}
                      onRemove={() => removeExercise(ex.id!)}
                      onMoveUp={() => move(ex.id!, -1)}
                      onMoveDown={() => move(ex.id!, 1)}
                    />
                  ))}
                </div>

                <div className="flex gap-2 pt-1">
                  <Button
                    variant="secondary"
                    onClick={() => setPickerOpen(true)}
                    className="flex-1"
                  >
                    📚 Biblioteca
                  </Button>
                  <Button
                    onClick={() => setInSession(true)}
                    disabled={!exercises || exercises.length === 0}
                    className="flex-1"
                  >
                    ▶ Iniciar
                  </Button>
                </div>
              </div>
            );
          }}
        />
        {pickerOpen && (
          <ExercisePicker
            onAdd={addExerciseFromLibrary}
            onClose={() => setPickerOpen(false)}
          />
        )}
      </>
    );
  if (tab === 'stats')
    return (
      <DashboardView onBack={() => setTab('home')} bottomNav={bottomNav} />
    );
  if (tab === 'evolution') return <Evolution nav={bottomNav} />;
  if (tab === 'diet') return <DietView bottomNav={bottomNav} />;

  if (tab === 'new') {
    return (
      <AppShell title="Novo Treino" bottomNav={bottomNav}>
        <Card className="space-y-3">
          <label className="text-[11px] text-text-3 font-mono-ui uppercase tracking-[0.15em] font-bold">
            Nome do Treino
          </label>
          <Input
            value={workoutName}
            onChange={setWorkoutName}
            placeholder="Ex: Treino A — Peito"
            autoFocus
            onKeyDown={(e) => e.key === 'Enter' && createWorkout()}
          />
          {folders.length > 0 && (
            <label className="folder-select">
              Pasta
              <select
                value={folderId ?? ''}
                onChange={(e) =>
                  setFolderId(Number(e.target.value) || undefined)
                }
              >
                <option value="">Sem pasta</option>
                {folders.map((f) => (
                  <option value={f.id} key={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button
            fullWidth
            size="lg"
            onClick={createWorkout}
            disabled={!workoutName.trim() || creating}
          >
            Criar Treino
          </Button>
        </Card>

        <div className="mt-6">
          <SectionTitle>Sugestões Rápidas</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            {[
              { emoji: '💪', name: 'Treino A — Peito' },
              { emoji: '🔙', name: 'Treino B — Costas' },
              { emoji: '🦵', name: 'Treino C — Pernas' },
              { emoji: '🏋️', name: 'Treino D — Ombros' },
            ].map((item, i) => (
              <StaggerItem key={item.name} delay={i * 0.04}>
                <button
                  onClick={() => setWorkoutName(item.name)}
                  className="w-full bg-bg-1 border border-white/[0.06] rounded-2xl px-3 py-3 text-left hover:bg-bg-2 active:scale-95 transition-all"
                >
                  <div className="text-lg">{item.emoji}</div>
                  <div className="text-[11px] font-mono-ui uppercase tracking-wider text-text-1 mt-1">
                    {item.name}
                  </div>
                </button>
              </StaggerItem>
            ))}
          </div>
        </div>

        <div className="mt-6">
          <Button variant="secondary" fullWidth onClick={() => setTab('home')}>
            ← Voltar
          </Button>
        </div>
      </AppShell>
    );
  }

  if (tab === 'agenda')
    return <CalendarView initial={agendaDay} nav={bottomNav} />;
  if (tab === 'profile')
    return <ProfileView onBack={() => setTab('home')} bottomNav={bottomNav} />;

  return null;
}

/* ══════════════ HELPERS ══════════════ */

function ExerciseItem({
  ex,
  isFirst,
  isLast,
  onRemove,
  onMoveUp,
  onMoveDown,
}: {
  ex: {
    id?: number;
    name: string;
    order: number;
    targetSets?: number;
    targetRepsMin?: number;
    targetRepsMax?: number;
    note?: string;
    primaryGroup?: string;
    useRIR?: boolean;
    targetRIR?: number;
  };
  isFirst: boolean;
  isLast: boolean;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}) {
  return (
    <div className="bg-bg-2 rounded-2xl p-3 space-y-2.5 border border-white/[0.04]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="flex flex-col gap-0.5 flex-shrink-0">
            <button
              onClick={onMoveUp}
              disabled={isFirst}
              className="w-5 h-4 flex items-center justify-center rounded text-[11px] text-text-3 hover:text-accent hover:bg-accent-dim disabled:opacity-20 active:scale-90 transition"
            >
              ▲
            </button>
            <button
              onClick={onMoveDown}
              disabled={isLast}
              className="w-5 h-4 flex items-center justify-center rounded text-[11px] text-text-3 hover:text-accent hover:bg-accent-dim disabled:opacity-20 active:scale-90 transition"
            >
              ▼
            </button>
          </div>

          <span className="w-7 h-7 rounded-lg bg-accent-dim text-accent text-[11px] font-bold flex items-center justify-center flex-shrink-0 font-mono-ui">
            {ex.order}
          </span>
          <span className="font-medium text-sm truncate text-text-0">
            {ex.name}
          </span>
        </div>

        <button
          onClick={onRemove}
          className="text-text-3 hover:text-danger text-sm w-7 h-7 flex items-center justify-center rounded-lg hover:bg-danger/10 active:scale-90 transition-all flex-shrink-0"
        >
          ✕
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] text-text-3 font-mono-ui uppercase tracking-wider">
          Séries
        </span>
        <input
          className="w-12 bg-bg-3 rounded-lg px-2 py-1 outline-none text-center text-xs text-text-0 border border-white/[0.04] focus:border-accent/50 font-mono-ui"
          inputMode="numeric"
          placeholder="3"
          value={ex.targetSets ?? ''}
          onChange={(e) => {
            if (!/^([1-9]\d{0,2})?$/.test(e.target.value)) return;
            const v = Number(e.target.value) || undefined;
            db.exercises.update(ex.id!, { targetSets: v });
          }}
        />

        <span className="text-[11px] text-text-3 font-mono-ui uppercase tracking-wider ml-2">
          Reps
        </span>
        <input
          className="w-12 bg-bg-3 rounded-lg px-2 py-1 outline-none text-center text-xs text-text-0 border border-white/[0.04] focus:border-accent/50 font-mono-ui"
          inputMode="numeric"
          placeholder="min"
          value={ex.targetRepsMin ?? ''}
          onChange={(e) => {
            if (!/^([1-9]\d{0,2})?$/.test(e.target.value)) return;
            const v = Number(e.target.value) || undefined;
            db.exercises.update(ex.id!, { targetRepsMin: v });
          }}
        />
        <span className="text-text-3 text-xs">—</span>
        <input
          className="w-12 bg-bg-3 rounded-lg px-2 py-1 outline-none text-center text-xs text-text-0 border border-white/[0.04] focus:border-accent/50 font-mono-ui"
          inputMode="numeric"
          placeholder="max"
          value={ex.targetRepsMax ?? ''}
          onChange={(e) => {
            if (!/^([1-9]\d{0,2})?$/.test(e.target.value)) return;
            const v = Number(e.target.value) || undefined;
            db.exercises.update(ex.id!, { targetRepsMax: v });
          }}
        />

        <label className="flex items-center gap-1.5 cursor-pointer ml-auto">
          <input
            type="checkbox"
            checked={ex.useRIR ?? false}
            onChange={(e) =>
              db.exercises.update(ex.id!, { useRIR: e.target.checked })
            }
            className="w-3.5 h-3.5 accent-accent"
          />
          <span className="text-[11px] text-text-2 font-mono-ui uppercase tracking-wider">
            🧠 RIR
          </span>
        </label>

        {ex.useRIR && (
          <select
            className="bg-bg-3 rounded-lg px-2 py-0.5 text-[11px] border border-white/[0.04] outline-none text-text-1 font-mono-ui"
            value={ex.targetRIR ?? 2}
            onChange={(e) =>
              db.exercises.update(ex.id!, {
                targetRIR: parseInt(e.target.value),
              })
            }
          >
            {[0, 1, 2, 3, 4].map((v) => (
              <option key={v} value={v}>
                RIR {v}
              </option>
            ))}
          </select>
        )}
      </div>

      <input
        className="w-full bg-bg-3 rounded-lg px-2.5 py-1.5 outline-none text-[11px] border border-white/[0.04] focus:border-accent/40 text-text-1"
        placeholder="📝 Nota permanente"
        value={ex.note ?? ''}
        onChange={(e) =>
          db.exercises.update(ex.id!, { note: e.target.value || undefined })
        }
      />
    </div>
  );
}
