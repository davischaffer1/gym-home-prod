import { ChevronLeft, ChevronRight, Droplet, Plus, Trash2 } from 'lucide-react';
import { Heading, LinkRow, fmt, useToday } from './Design';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type MealType } from './db';
import { MEAL_LABELS } from './foodDatabase';
import {
  getDaySummary,
  getMealsByType,
  getOrCreateGoal,
  getWater,
  addWater,
  resetWater,
} from './nutrition';
import FoodPicker from './FoodPicker';
import NutritionGoalView from './NutritionGoalView';
import NutritionAnalysisView from './NutritionAnalysisView';
import EnergyBalanceView from './EnergyBalanceView';

interface Props {
  bottomNav?: ReactNode;
}

const MEAL_ORDER: MealType[] = [
  'cafe',
  'almoco',
  'lanche2',
  'lanche1',
  'jantar',
  'ceia',
  'pre',
  'pos',
];

export default function DietView({ bottomNav }: Props) {
  const [picked, setSelectedDate] = useState<string>();
  const today = useToday();
  const selectedDate = picked ?? today;
  const [expanded, expand] = useState<MealType>();
  const [waterOpen, toggleWater] = useState(false);
  const [pickerMeal, setPickerMeal] = useState<MealType | null>(null);
  const [showGoalView, setShowGoalView] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [showEnergy, setShowEnergy] = useState(false);

  const profile = useLiveQuery(() => db.profile.toCollection().first(), []);
  const goal = useLiveQuery(() => db.nutritionGoals.toCollection().first(), []);
  const summary = useLiveQuery(
    () => getDaySummary(selectedDate),
    [selectedDate]
  );
  const meals = useLiveQuery(
    () => getMealsByType(selectedDate),
    [selectedDate]
  );

  const water = useLiveQuery(() => getWater(selectedDate), [selectedDate]);

  useEffect(() => {
    if (
      profile?.weightKg &&
      profile?.heightCm &&
      profile?.age &&
      profile?.sex &&
      !goal
    ) {
      getOrCreateGoal(
        profile.weightKg,
        profile.heightCm,
        profile.age,
        profile.sex
      );
    }
  }, [profile, goal]);

  if (showGoalView) {
    return <NutritionGoalView onBack={() => setShowGoalView(false)} />;
  }

  if (showAnalysis) {
    return <NutritionAnalysisView onBack={() => setShowAnalysis(false)} />;
  }

  if (showEnergy) {
    // Import dinâmico pra evitar carregar sem necessidade
    return <EnergyBalanceView onBack={() => setShowEnergy(false)} />;
  }

  async function handleAddEntry(entry: {
    foodId: number;
    foodName: string;
    quantityG: number;
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
  }) {
    if (!pickerMeal) return;
    await db.mealEntries.add({
      date: selectedDate,
      mealType: pickerMeal,
      foodId: entry.foodId,
      foodName: entry.foodName,
      quantityG: entry.quantityG,
      kcal: entry.kcal,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
      fiber: entry.fiber,
      createdAt: Date.now(),
    });
    expand(pickerMeal);
    setPickerMeal(null);
  }

  async function removeEntry(id: number) {
    if (!confirm('Remover esse item?')) return;
    await db.mealEntries.delete(id);
  }

  function changeDate(delta: number) {
    const d = new Date(selectedDate + 'T12:00:00');
    d.setDate(d.getDate() + delta);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const next = `${y}-${m}-${day}`;
    setSelectedDate(next === today ? undefined : next);
    expand(undefined);
  }

  const isToday = selectedDate === today;
  const dateLabel = new Date(selectedDate + 'T12:00:00').toLocaleDateString(
    'pt-BR',
    { weekday: 'short', day: '2-digit', month: 'short' }
  );

  const progress = (v: number, target?: number) =>
    target ? Math.min(100, (100 * v) / target) : 0;
  const waterGoal = profile?.weightKg ? profile.weightKg * 35 : undefined;
  const macros = [
    ['Proteína', summary?.protein ?? 0, goal?.targetProtein, 'var(--orange)'],
    ['Carboidratos', summary?.carbs ?? 0, goal?.targetCarbs, '#efda95'],
    ['Gorduras', summary?.fat ?? 0, goal?.targetFat, '#8faec8'],
  ] as const;
  const calories = Math.round(summary?.kcal ?? 0);
  const percentage = progress(calories, goal?.targetKcal);
  return (
    <main className="fit diet">
      <Heading title="Dieta" />
      <div className="period">
        <button onClick={() => changeDate(-1)} aria-label="Dia anterior">
          <ChevronLeft />
        </button>
        <button onClick={() => setSelectedDate(undefined)}>
          {isToday ? 'Hoje' : dateLabel}
        </button>
        <button
          disabled={isToday}
          onClick={() => changeDate(1)}
          aria-label="Dia seguinte"
        >
          <ChevronRight />
        </button>
      </div>
      <button
        className="kcal"
        onClick={() =>
          goal ? setShowGoalView(true) : (location.hash = '/profile')
        }
        aria-label="Configurar meta calórica"
      >
        <svg viewBox="0 0 104 104" aria-hidden="true">
          <circle
            cx="52"
            cy="52"
            r="47"
            fill="none"
            stroke="#322f2d"
            strokeWidth="7"
            pathLength="80"
            strokeDasharray=".18 .82"
          />
          {percentage > 0 && (
            <circle
              cx="52"
              cy="52"
              r="47"
              fill="none"
              stroke="currentColor"
              transform="rotate(-90 52 52)"
              pathLength="100"
              strokeDasharray={percentage + ' 100'}
              strokeWidth="7"
              strokeLinecap="round"
            />
          )}
        </svg>
        <b>{fmt(calories)}</b>
        <span>
          {goal ? 'de ' + fmt(goal.targetKcal) + ' kcal' : 'Configurar perfil'}
        </span>
      </button>
      {macros.map(([name, v, target, c]) => (
        <div
          key={name}
          className="macro"
          title={target ? 'Meta de ' + fmt(target) + ' g' : undefined}
        >
          <span>{name}</span>
          <div>
            <i style={{ width: progress(v, target) + '%', background: c }} />
          </div>
          <span>{fmt(v, 0)} g</span>
        </div>
      ))}
      <div className="water">
        <button
          onClick={() => toggleWater(!waterOpen)}
          aria-expanded={waterOpen}
        >
          <Droplet color="#76b7e3" size={26} />
          Água
        </button>
        <span>
          {fmt((water ?? 0) / 1000, 2)}
          {waterGoal ? ' / ' + fmt(waterGoal / 1000) : ''} L
        </span>
        <button className="hot" onClick={() => addWater(selectedDate, 300)}>
          + 300 ml
        </button>
      </div>
      {waterOpen && (
        <div className="between options">
          {[100, 250, 500].map((n) => (
            <button key={n} onClick={() => addWater(selectedDate, n)}>
              + {n} ml
            </button>
          ))}
          <button
            onClick={() =>
              confirm('Zerar a água deste dia?') && resetWater(selectedDate)
            }
          >
            Zerar
          </button>
        </div>
      )}
      <h2>Refeições</h2>
      {MEAL_ORDER.map((meal) => {
        const info = meals?.[meal],
          label = MEAL_LABELS[meal].label;
        const food =
          meal === 'cafe'
            ? 0
            : meal === 'almoco'
              ? 1
              : meal === 'jantar'
                ? 3
                : 2;
        return (
          <section className="meal" key={meal}>
            <div className="item">
              <button
                onClick={() =>
                  info
                    ? expand(expanded === meal ? undefined : meal)
                    : setPickerMeal(meal)
                }
                aria-expanded={expanded === meal}
              >
                <img src={'/images/food-' + food + '.webp'} alt="" />
                <div>
                  <strong>{label}</strong>
                  <p>{fmt(info?.totals.kcal ?? 0, 0)} kcal</p>
                </div>
              </button>
              <button
                aria-label={'Adicionar em ' + label}
                className="add"
                onClick={() => setPickerMeal(meal)}
              >
                <Plus size={19} />
              </button>
            </div>
            {expanded === meal &&
              info?.entries.map((row) => (
                <div className="log" key={row.id}>
                  <div>
                    {row.foodName}
                    <p>
                      {fmt(row.quantityG)} g · {fmt(row.kcal, 0)} kcal
                    </p>
                  </div>
                  <button
                    onClick={() => removeEntry(row.id)}
                    aria-label={'Remover ' + row.foodName}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              ))}
          </section>
        );
      })}
      <LinkRow
        action={() =>
          goal ? setShowGoalView(true) : (location.hash = '/profile')
        }
      >
        Metas nutricionais
      </LinkRow>
      <LinkRow action={() => setShowEnergy(true)}>Balanço energético</LinkRow>
      <LinkRow action={() => setShowAnalysis(true)}>
        Análise nutricional
      </LinkRow>
      {pickerMeal && (
        <FoodPicker
          mealType={pickerMeal}
          onAdd={handleAddEntry}
          onClose={() => setPickerMeal(null)}
        />
      )}
      {bottomNav}
    </main>
  );
}
