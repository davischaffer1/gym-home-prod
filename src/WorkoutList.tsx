import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronRight,
  Ellipsis,
  Folder,
  FolderOpen,
  FolderPlus,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Workout, WorkoutFolder, Exercise } from './db';
import { photo } from './Design';
import { Modal } from './ui';
import { deleteFolder, moveWorkout, saveFolder } from './workoutFolders';
import './folders.css';

interface Props {
  folders: WorkoutFolder[];
  workouts: Workout[];
  exercises: Exercise[];
  selected: number | null;
  select: (id: number | null) => void;
  create: (folderId?: number) => void;
  editor: (workout: Workout, move: () => void) => ReactNode;
}
type Dialog =
  { folder: WorkoutFolder; initial: Set<number> } | { move: Workout };

export default function WorkoutList({
  folders,
  workouts,
  exercises,
  selected,
  select,
  create,
  editor,
}: Props) {
  const [open, setOpen] = useState<number>();
  const [dialog, setDialog] = useState<Dialog>();
  const selectedFolder = workouts.find((w) => w.id === selected)?.folderId;
  useEffect(() => {
    if (selectedFolder !== undefined) setOpen(selectedFolder);
  }, [selectedFolder, selected]);
  const folderNames = new Map(folders.map((f) => [f.id!, f.name]));
  const loose = workouts.filter(
    (w) => !w.folderId || !folderNames.has(w.folderId)
  );
  function manage(folder: WorkoutFolder = { name: '' }) {
    const initial = new Set(
      workouts
        .filter((w) => folder.id !== undefined && w.folderId === folder.id)
        .map((w) => w.id!)
    );
    setDialog({ folder, initial });
  }
  function row(w: Workout) {
    return (
      <div key={w.id} className="workout">
        <button
          className="item"
          aria-expanded={selected === w.id}
          onClick={() => select(selected === w.id ? null : w.id!)}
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
        {selected === w.id && editor(w, () => setDialog({ move: w }))}
      </div>
    );
  }
  function close(id?: number) {
    setDialog(undefined);
    if (id !== undefined) setOpen(id);
  }
  return (
    <section className="workouts" aria-label="Meus treinos">
      <div className="between">
        <h2>Meus treinos</h2>
        <div className="folder-actions">
          <button
            className="hot"
            onClick={() => manage()}
            aria-label="Nova pasta"
            title="Nova pasta"
          >
            <FolderPlus size={22} />
          </button>
          <button
            className="hot"
            aria-label="Novo treino"
            title="Novo treino"
            onClick={() => create()}
          >
            <Plus />
          </button>
        </div>
      </div>
      {folders.map((folder) => {
        const members = workouts.filter((w) => w.folderId === folder.id);
        const expanded = open === folder.id;
        const Icon = expanded ? FolderOpen : Folder;
        return (
          <div key={folder.id} className="folder-block">
            <div className="folder-heading">
              <button
                className="folder-toggle"
                aria-expanded={expanded}
                onClick={() => {
                  if (selectedFolder !== undefined) select(null);
                  setOpen(expanded ? undefined : folder.id);
                }}
              >
                <span className="folder-icon">
                  <Icon size={24} strokeWidth={1.8} />
                </span>
                <span>
                  <strong>{folder.name}</strong>
                  <small>
                    {members.length === 1
                      ? '1 treino'
                      : members.length + ' treinos'}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
              <button
                className="folder-edit"
                aria-label={'Editar pasta ' + folder.name}
                onClick={() => manage(folder)}
              >
                <Ellipsis size={21} />
              </button>
            </div>
            {expanded && (
              <div className="folder-contents">
                {members.map(row)}
                <div className="folder-links">
                  <button onClick={() => create(folder.id)}>
                    <Plus size={17} />
                    Novo treino
                  </button>
                  {workouts.length > 0 && (
                    <button onClick={() => manage(folder)}>Organizar</button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
      {folders.length > 0 && loose.length > 0 && (
        <h3 className="loose-title">Sem pasta</h3>
      )}
      {loose.map(row)}
      {!workouts.length && !folders.length && (
        <p className="empty">Seus treinos vão aparecer aqui.</p>
      )}
      {dialog && (
        <FolderDialog
          dialog={dialog}
          folders={folders}
          workouts={workouts}
          close={close}
        />
      )}
    </section>
  );
}

function FolderDialog({
  dialog,
  folders,
  workouts,
  close,
}: {
  dialog: Dialog;
  folders: WorkoutFolder[];
  workouts: Workout[];
  close: (id?: number) => void;
}) {
  const [name, setName] = useState(
    'folder' in dialog ? dialog.folder.name : ''
  );
  const [marked, setMarked] = useState(
    'folder' in dialog ? dialog.initial : new Set<number>()
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [confirming, confirmDelete] = useState(false);
  const editId = 'folder' in dialog ? dialog.folder.id : undefined;
  const title =
    'move' in dialog
      ? 'Mover treino'
      : confirming
        ? 'Excluir pasta?'
        : editId
          ? 'Editar pasta'
          : 'Nova pasta';
  async function run(action: () => Promise<number | undefined>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      close(await action());
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Não foi possível salvar. Tente novamente.'
      );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  const targets = [{ id: undefined, name: 'Sem pasta' }, ...folders];
  return (
    <Modal
      title={title}
      onClose={() => {
        if (!lock.current) close();
      }}
    >
      <div className="folder-dialog">
        {error && <p role="alert">{error}</p>}
        {'move' in dialog ? (
          <>
            <p>{dialog.move.name}</p>
            {targets.map((f) => (
              <button
                className="folder-option"
                key={f.id ?? 'loose'}
                disabled={busy || f.id === dialog.move.folderId}
                onClick={() =>
                  run(async () => {
                    await moveWorkout(dialog.move.id!, f.id);
                    return f.id;
                  })
                }
              >
                <Folder size={19} />
                <span>{f.name}</span>
                {f.id === dialog.move.folderId && <Check size={19} />}
              </button>
            ))}
          </>
        ) : confirming && editId ? (
          <>
            <p>
              Os treinos de “{dialog.folder.name}” voltarão para “Sem pasta”. Os
              exercícios e o histórico serão mantidos.
            </p>
            <button
              className="folder-delete"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await deleteFolder(editId);
                  return undefined;
                })
              }
            >
              Excluir apenas a pasta
            </button>
            <button
              className="folder-cancel"
              disabled={busy}
              onClick={() => confirmDelete(false)}
            >
              Cancelar
            </button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const added = [...marked].filter((id) => !dialog.initial.has(id));
              const removed = [...dialog.initial].filter(
                (id) => !marked.has(id)
              );
              void run(() => saveFolder({ id: editId, name }, added, removed));
            }}
          >
            <label>
              Nome da pasta
              <input
                autoFocus={!editId}
                placeholder="Ex. Upper/Lower"
                maxLength={60}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError('');
                }}
              />
            </label>
            {workouts.length > 0 && (
              <fieldset>
                <legend>Treinos na pasta ({marked.size})</legend>
                <p>
                  Marque para mover para esta pasta. Desmarque para deixar sem
                  pasta.
                </p>
                <div className="folder-choices">
                  {workouts.map((w) => {
                    const source = folders.find((f) => f.id === w.folderId);
                    return (
                      <label key={w.id} className="folder-option">
                        <input
                          type="checkbox"
                          checked={marked.has(w.id!)}
                          onChange={(e) => {
                            const copy = new Set(marked);
                            if (e.target.checked) copy.add(w.id!);
                            else copy.delete(w.id!);
                            setMarked(copy);
                          }}
                        />
                        <span>
                          {w.name}
                          {source && source.id !== editId && (
                            <small>Em {source.name}</small>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
            <button className="orange" disabled={busy || !name.trim()}>
              {editId ? 'Salvar alterações' : 'Criar pasta'}
            </button>
            {editId && (
              <button
                type="button"
                className="folder-delete"
                disabled={busy}
                onClick={() => confirmDelete(true)}
              >
                <Trash2 size={16} />
                Excluir pasta
              </button>
            )}
          </form>
        )}
      </div>
    </Modal>
  );
}
