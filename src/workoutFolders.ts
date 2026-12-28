import { db, type WorkoutFolder } from './db';

const normalize = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ');
const key = (s: string) => normalize(s).toLocaleLowerCase('pt-BR');

async function requireFolder(id: number) {
  if (!(await db.workoutFolders.get(id)))
    throw new Error('Essa pasta foi excluída. Escolha outra pasta.');
}

// Only apply membership changes made in the dialog. A rename alone must not
// revert a move made since the dialog was opened.
export async function saveFolder(
  folder: WorkoutFolder,
  added: number[],
  removed: number[]
) {
  const name = normalize(folder.name);
  if (!name) throw new Error('Informe um nome para a pasta.');
  if (key(name) === 'sem pasta')
    throw new Error(
      'Escolha outro nome. “Sem pasta” identifica os treinos avulsos.'
    );
  return db.transaction('rw', db.workoutFolders, db.workouts, async () => {
    const existing = await db.workoutFolders.toArray();
    if (existing.some((f) => f.id !== folder.id && key(f.name) === key(name)))
      throw new Error('Já existe uma pasta com esse nome.');
    let id = folder.id;
    if (id !== undefined) {
      await requireFolder(id);
      await db.workoutFolders.update(id, { name });
    } else {
      id = await db.workoutFolders.add({ name });
    }
    if (added.length)
      await db.workouts.where('id').anyOf(added).modify({ folderId: id });
    if (removed.length)
      await db.workouts
        .where('id')
        .anyOf(removed)
        .and((w) => w.folderId === id)
        .modify({ folderId: undefined });
    return id;
  });
}
export async function deleteFolder(id: number) {
  await db.transaction('rw', db.workoutFolders, db.workouts, async () => {
    await db.workouts
      .where('folderId')
      .equals(id)
      .modify({ folderId: undefined });
    await db.workoutFolders.delete(id);
  });
}
export async function moveWorkout(id: number, folderId?: number) {
  await db.transaction('rw', db.workoutFolders, db.workouts, async () => {
    if (folderId !== undefined) await requireFolder(folderId);
    if (!(await db.workouts.update(id, { folderId })))
      throw new Error('Este treino não existe mais.');
  });
}
export async function addWorkout(name: string, folderId?: number) {
  return db.transaction('rw', db.workoutFolders, db.workouts, async () => {
    if (folderId !== undefined) await requireFolder(folderId);
    return db.workouts.add({ name, folderId, createdAt: Date.now() });
  });
}
