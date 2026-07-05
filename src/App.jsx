import React, { useState, useEffect, useMemo } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Moon, Dumbbell, Apple, Activity, TrendingUp, Plus, Trash2, Check } from "lucide-react";

// ---------- storage helpers (browser localStorage — persists on-device) ----------
const STORAGE_PREFIX = "recomp-log:";
async function loadKey(key, fallback) {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
async function saveKey(key, value) {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch (e) {
    console.error("storage save failed", e);
  }
}

const todayStr = () => new Date().toISOString().slice(0, 10);

const CALORIE_TARGET = 1700;
const PROTEIN_MIN = 100;
const PROTEIN_MAX = 120;

const WORKOUT_TYPES = {
  legs: {
    label: "Legs",
    color: "#0D9488",
    note: "Priority: hip/hamstring shape over quad bulk — keeps legs long and lean.",
    exercises: [
      "Hip thrust — 4x10-12 (heavy, #1 shape exercise)",
      "Romanian deadlift — 3x10 (straps)",
      "Cable kickback — 3x15/side",
      "Walking lunge — 3x12/side",
      "Leg press — light/moderate only (optional)",
    ],
  },
  backshoulders: {
    label: "Back / Shoulders",
    color: "#4F46E5",
    note: "Priority: delt cap + V-taper — this is the highest-leverage day for the look.",
    exercises: [
      "Lateral raise — 4x15 (light, high rep)",
      "Face pull — 3x15",
      "Rear delt fly — 3x15",
      "Single-arm row — 3x10/side (straps)",
      "Lat pulldown — 3x10 (straps optional)",
    ],
  },
  armscore: {
    label: "Arms / Core",
    color: "#D97706",
    note: "Priority: triceps for underarm tightening; anti-rotation core over crunches.",
    exercises: [
      "Triceps kickback — 3x15",
      "Overhead triceps extension — 3x12",
      "Dips — 3x10 (assisted ok)",
      "Plank — 3x45sec",
      "Dead bug — 3x12/side",
      "Light biceps — 2x12 (secondary)",
    ],
  },
  cardiocore: {
    label: "Cardio / Core",
    color: "#DB2777",
    note: "Fasted incline walk; side plank for waist definition (visual, not fat-burning).",
    exercises: [
      "Incline walk — 30 min, 10-12% incline",
      "Side plank — 3x30sec/side",
      "Bicycle crunch — 3x15 (optional)",
    ],
  },
  rest: {
    label: "Rest",
    color: "#78716C",
    note: "Weekend rest day — light mobility only, no training fatigue.",
    exercises: [
      "Cat-cow — 10 reps",
      "Child's pose — 45 sec",
      "Seated forward fold — 45 sec",
      "Hip flexor lunge stretch — 30 sec/side",
      "Thread the needle — 30 sec/side",
      "Standing quad stretch — 30 sec/side",
    ],
  },
};

// Every day, including rest days — separate from the main session above.
const DAILY_POSTURE = [
  "Chin tucks — 2x10",
  "Wall angels — 2x10",
  "Doorway chest stretch — 30 sec/side",
];

const QUICK_SEARCHES = ["3 eggs", "Greek yogurt", "Chicken breast", "Cherries", "Chia seeds"];

// ---------- USDA FoodData Central helpers ----------
// Docs: https://fdc.nal.usda.gov/api-guide — DEMO_KEY works but is capped at
// 30 requests/hour and 50/day. Get a free unlimited-ish key (1,000/hr) at
// https://fdc.nal.usda.gov/api-key-signup and paste it into the field in the Food tab.
const USDA_SEARCH_URL = "https://api.nal.usda.gov/fdc/v1/foods/search";

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

// Pulls per-100g macros out of a FoodData Central food record. FDC's
// foodNutrients array uses different nutrient names across its data sets, so
// we match loosely by name.
function extractMacros(food) {
  const nutrients = food?.foodNutrients || [];
  const find = (names, unit) => {
    const hit = nutrients.find((n) => {
      const nm = (n.nutrientName || "").toLowerCase();
      const matchesName = names.some((needle) => nm.includes(needle));
      const matchesUnit = !unit || (n.unitName || "").toUpperCase() === unit;
      return matchesName && matchesUnit;
    });
    return hit ? Number(hit.value) || 0 : 0;
  };
  return {
    cal: find(["energy"], "KCAL") || find(["energy"]),
    protein: find(["protein"]),
    carbs: find(["carbohydrate, by difference"]) || find(["carbohydrate"]),
    fat: find(["total lipid (fat)"]) || find(["total lipid"]),
  };
}

async function searchUSDAFoods(query, apiKey) {
  const key = apiKey && apiKey.trim() ? apiKey.trim() : "DEMO_KEY";
  const url = `${USDA_SEARCH_URL}?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(query)}&pageSize=10`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 429) throw new Error("Rate limit hit — if you're on DEMO_KEY, get your own free key (see above).");
    throw new Error(`USDA lookup failed (HTTP ${res.status})`);
  }
  const data = await res.json();
  return data.foods || [];
}

function Ring({ pct, color, size = 120, stroke = 12, label, sub }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, pct));
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EDE6D6" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={`${c * clamped} ${c}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dasharray 0.4s ease" }}
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 20, fontWeight: 700, color: "#2B2A26" }}>{label}</div>
        <div style={{ fontSize: 10, color: "#8F8878", letterSpacing: 0.5 }}>{sub}</div>
      </div>
    </div>
  );
}

function Card({ children, style }) {
  return (
    <div
      style={{
        background: "#FFFFFF",
        border: "1px solid #E8E1D2",
        borderRadius: 14,
        padding: 16,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function SectionLabel({ icon, children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, color: "#8F8878", fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", fontFamily: "'Space Grotesk', sans-serif" }}>
      {icon}
      {children}
    </div>
  );
}

function inputStyle() {
  return {
    background: "#FBF8F2",
    border: "1px solid #DDD4C0",
    borderRadius: 8,
    padding: "8px 10px",
    color: "#2B2A26",
    fontSize: 14,
    width: "100%",
    fontFamily: "inherit",
  };
}
function btnStyle(bg = "#0D9488") {
  return {
    background: bg,
    color: "#FFFFFF",
    border: "none",
    borderRadius: 8,
    padding: "8px 14px",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    fontFamily: "'Space Grotesk', sans-serif",
  };
}

export default function App() {
  const [tab, setTab] = useState("dashboard");
  const [loaded, setLoaded] = useState(false);

  const [bodyEntries, setBodyEntries] = useState([]);
  const [whoopEntries, setWhoopEntries] = useState([]);
  const [workoutLog, setWorkoutLog] = useState({}); // date -> {type, done: [exercise names]}
  const [postureLog, setPostureLog] = useState({}); // date -> [posture exercise names done] — every day, incl. rest days
  const [foodLog, setFoodLog] = useState({}); // date -> [{name, cal, protein, carbs, fat, grams}]

  useEffect(() => {
    (async () => {
      setBodyEntries(await loadKey("body-entries", []));
      setWhoopEntries(await loadKey("whoop-entries", []));
      setWorkoutLog(await loadKey("workout-log", {}));
      setPostureLog(await loadKey("posture-log", {}));
      setFoodLog(await loadKey("food-log", {}));
      setLoaded(true);
    })();
  }, []);

  useEffect(() => { if (loaded) saveKey("body-entries", bodyEntries); }, [bodyEntries, loaded]);
  useEffect(() => { if (loaded) saveKey("whoop-entries", whoopEntries); }, [whoopEntries, loaded]);
  useEffect(() => { if (loaded) saveKey("workout-log", workoutLog); }, [workoutLog, loaded]);
  useEffect(() => { if (loaded) saveKey("posture-log", postureLog); }, [postureLog, loaded]);
  useEffect(() => { if (loaded) saveKey("food-log", foodLog); }, [foodLog, loaded]);

  const todayFoods = foodLog[todayStr()] || [];
  const totals = useMemo(
    () =>
      todayFoods.reduce(
        (a, f) => ({
          cal: a.cal + Number(f.cal || 0),
          protein: a.protein + Number(f.protein || 0),
          carbs: a.carbs + Number(f.carbs || 0),
          fat: a.fat + Number(f.fat || 0),
        }),
        { cal: 0, protein: 0, carbs: 0, fat: 0 }
      ),
    [todayFoods]
  );
  const calRemaining = CALORIE_TARGET - totals.cal;
  const proteinRemaining = PROTEIN_MIN - totals.protein;

  const latestWhoop = whoopEntries[whoopEntries.length - 1];
  const latestBody = bodyEntries[bodyEntries.length - 1];
  const firstBody = bodyEntries[0];
  const todayWorkout = workoutLog[todayStr()];
  const todayPosture = postureLog[todayStr()] || [];

  const tabs = [
    { id: "dashboard", label: "Today", icon: <Activity size={16} /> },
    { id: "food", label: "Food", icon: <Apple size={16} /> },
    { id: "workout", label: "Workout", icon: <Dumbbell size={16} /> },
    { id: "whoop", label: "Whoop", icon: <Moon size={16} /> },
    { id: "body", label: "Body", icon: <TrendingUp size={16} /> },
  ];

  if (!loaded) {
    return (
      <div style={{ background: "#F7F2E9", height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#8F8878", fontFamily: "sans-serif" }}>
        Loading your data…
      </div>
    );
  }

  return (
    <div style={{ background: "#F7F2E9", minHeight: "100vh", color: "#2B2A26", fontFamily: "'Inter', system-ui, sans-serif", paddingBottom: 90 }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600&display=swap');
        * { box-sizing: border-box; }
        input:focus, select:focus { outline: 2px solid #0D9488; }
        button:focus-visible { outline: 2px solid #0D9488; }
      `}</style>

      <div style={{ padding: "22px 18px 10px" }}>
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 22, fontWeight: 700, letterSpacing: -0.5 }}>Recomp Log</div>
        <div style={{ fontSize: 12, color: "#8F8878", marginTop: 2 }}>
          {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
        </div>
      </div>

      <div style={{ padding: "0 16px" }}>
        {tab === "dashboard" && (
          <Dashboard
            totals={totals}
            calRemaining={calRemaining}
            proteinRemaining={proteinRemaining}
            latestWhoop={latestWhoop}
            latestBody={latestBody}
            todayWorkout={todayWorkout}
            todayPosture={todayPosture}
          />
        )}
        {tab === "food" && (
          <FoodTab
            foods={todayFoods}
            totals={totals}
            calRemaining={calRemaining}
            proteinRemaining={proteinRemaining}
            onAdd={(item) =>
              setFoodLog((prev) => ({ ...prev, [todayStr()]: [...(prev[todayStr()] || []), item] }))
            }
            onRemove={(idx) =>
              setFoodLog((prev) => ({ ...prev, [todayStr()]: (prev[todayStr()] || []).filter((_, i) => i !== idx) }))
            }
          />
        )}
        {tab === "workout" && (
          <WorkoutTab
            todayWorkout={todayWorkout}
            onSetType={(type) =>
              setWorkoutLog((prev) => ({ ...prev, [todayStr()]: { type, done: prev[todayStr()]?.type === type ? prev[todayStr()].done : [] } }))
            }
            onToggleExercise={(ex) =>
              setWorkoutLog((prev) => {
                const cur = prev[todayStr()] || { type: null, done: [] };
                const done = cur.done.includes(ex) ? cur.done.filter((d) => d !== ex) : [...cur.done, ex];
                return { ...prev, [todayStr()]: { ...cur, done } };
              })
            }
            workoutLog={workoutLog}
            todayPosture={todayPosture}
            onTogglePosture={(ex) =>
              setPostureLog((prev) => {
                const cur = prev[todayStr()] || [];
                const next = cur.includes(ex) ? cur.filter((d) => d !== ex) : [...cur, ex];
                return { ...prev, [todayStr()]: next };
              })
            }
          />
        )}
        {tab === "whoop" && (
          <WhoopTab entries={whoopEntries} onAdd={(e) => setWhoopEntries((prev) => [...prev, e])} onDelete={(i) => setWhoopEntries((prev) => prev.filter((_, idx) => idx !== i))} />
        )}
        {tab === "body" && (
          <BodyTab entries={bodyEntries} onAdd={(e) => setBodyEntries((prev) => [...prev, e])} onDelete={(i) => setBodyEntries((prev) => prev.filter((_, idx) => idx !== i))} />
        )}
      </div>

      {/* bottom nav */}
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#FFFFFF", borderTop: "1px solid #E8E1D2", display: "flex", justifyContent: "space-around", padding: "10px 4px", paddingBottom: "max(10px, env(safe-area-inset-bottom))" }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              background: "none",
              border: "none",
              color: tab === t.id ? "#0D9488" : "#8F8878",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 3,
              fontSize: 10,
              fontFamily: "'Space Grotesk', sans-serif",
              cursor: "pointer",
              padding: "4px 8px",
            }}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Dashboard({ totals, calRemaining, proteinRemaining, latestWhoop, latestBody, todayWorkout, todayPosture }) {
  const calPct = totals.cal / CALORIE_TARGET;
  const proteinPct = totals.protein / PROTEIN_MAX;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Card>
        <SectionLabel icon={<Apple size={14} />}>Today's intake</SectionLabel>
        <div style={{ display: "flex", justifyContent: "space-around" }}>
          <Ring pct={calPct} color="#4F46E5" label={Math.round(totals.cal)} sub={`of ${CALORIE_TARGET} kcal`} />
          <Ring pct={proteinPct} color="#0D9488" label={`${totals.protein.toFixed(0)}g`} sub={`of ${PROTEIN_MIN}-${PROTEIN_MAX}g`} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 13 }}>
          <span style={{ color: "#8F8878" }}>Calories left</span>
          <span style={{ fontWeight: 700, color: calRemaining < 0 ? "#DB2777" : "#2B2A26" }}>{Math.round(calRemaining)} kcal</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
          <span style={{ color: "#8F8878" }}>Protein to hit minimum</span>
          <span style={{ fontWeight: 700, color: proteinRemaining > 0 ? "#D97706" : "#0D9488" }}>
            {proteinRemaining > 0 ? `${proteinRemaining.toFixed(0)}g needed` : "Target hit ✓"}
          </span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, paddingTop: 8, borderTop: "1px solid #EDE6D6", fontSize: 13 }}>
          <span style={{ color: "#8F8878" }}>Carbs today</span>
          <span style={{ fontWeight: 700 }}>{totals.carbs.toFixed(0)}g</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
          <span style={{ color: "#8F8878" }}>Fat today</span>
          <span style={{ fontWeight: 700 }}>{totals.fat.toFixed(0)}g</span>
        </div>
      </Card>

      <Card>
        <SectionLabel icon={<Moon size={14} />}>Latest Whoop</SectionLabel>
        {latestWhoop ? (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, flexWrap: "wrap", gap: 8 }}>
            <Stat label="Recovery" value={`${latestWhoop.recovery}%`} />
            <Stat label="Sleep" value={`${latestWhoop.sleepHours}h`} />
            <Stat label="HRV" value={latestWhoop.hrv} />
            <Stat label="Strain" value={latestWhoop.strain} />
          </div>
        ) : (
          <Empty>No Whoop entry yet — log today's readings.</Empty>
        )}
      </Card>

      <Card>
        <SectionLabel icon={<Dumbbell size={14} />}>Today's training</SectionLabel>
        {todayWorkout?.type ? (
          <div style={{ fontSize: 13 }}>
            <div style={{ color: WORKOUT_TYPES[todayWorkout.type].color, fontWeight: 700, marginBottom: 4 }}>{WORKOUT_TYPES[todayWorkout.type].label}</div>
            <div style={{ color: "#8F8878" }}>{todayWorkout.done.length} / {WORKOUT_TYPES[todayWorkout.type].exercises.length} exercises done</div>
          </div>
        ) : (
          <Empty>No workout logged today yet.</Empty>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, paddingTop: 8, borderTop: "1px solid #EDE6D6", fontSize: 13 }}>
          <span style={{ color: "#8F8878" }}>Daily posture routine</span>
          <span style={{ fontWeight: 700, color: todayPosture.length === DAILY_POSTURE.length ? "#0D9488" : "#2B2A26" }}>
            {todayPosture.length} / {DAILY_POSTURE.length}
          </span>
        </div>
      </Card>

      <Card>
        <SectionLabel icon={<TrendingUp size={14} />}>Latest body reading</SectionLabel>
        {latestBody ? (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, flexWrap: "wrap", gap: 8 }}>
            <Stat label="Weight" value={`${latestBody.weight}kg`} />
            <Stat label="Body fat" value={`${latestBody.bodyFat}%`} />
            <Stat label="SMM" value={`${latestBody.smm}kg`} />
            <Stat label="Score" value={latestBody.inbodyScore} />
          </div>
        ) : (
          <Empty>No InBody reading logged yet.</Empty>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 10, color: "#8F8878", textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 16 }}>{value}</div>
    </div>
  );
}
function Empty({ children }) {
  return <div style={{ color: "#78716C", fontSize: 13, fontStyle: "italic" }}>{children}</div>;
}

function FoodTab({ foods, totals, calRemaining, proteinRemaining, onAdd, onRemove }) {
  const [apiKey, setApiKey] = useState("");
  const [apiKeyLoaded, setApiKeyLoaded] = useState(false);
  const [showApiKeyField, setShowApiKeyField] = useState(false);

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [results, setResults] = useState([]);

  const [selected, setSelected] = useState(null); // { food, base } or null
  const [grams, setGrams] = useState("100");
  const [draft, setDraft] = useState(null); // { name, cal, protein, carbs, fat }

  useEffect(() => {
    (async () => {
      setApiKey(await loadKey("usda-api-key", ""));
      setApiKeyLoaded(true);
    })();
  }, []);
  useEffect(() => {
    if (apiKeyLoaded) saveKey("usda-api-key", apiKey);
  }, [apiKey, apiKeyLoaded]);

  async function runSearch(q) {
    const term = (q ?? query).trim();
    if (!term) return;
    setSearching(true);
    setSearchError(null);
    setResults([]);
    setSelected(null);
    setDraft(null);
    try {
      const foods = await searchUSDAFoods(term, apiKey);
      setResults(foods);
      if (foods.length === 0) setSearchError("no-matches");
    } catch (e) {
      setSearchError(e.message || "Couldn't reach the nutrition database.");
    } finally {
      setSearching(false);
    }
  }

  function selectFood(food) {
    const base = extractMacros(food);
    setSelected({ food, base });
    setGrams("100");
    setDraft({
      name: food.description,
      cal: Math.round(base.cal),
      protein: round1(base.protein),
      carbs: round1(base.carbs),
      fat: round1(base.fat),
    });
    setResults([]);
  }

  function addManually() {
    setSelected({ food: null, base: { cal: 0, protein: 0, carbs: 0, fat: 0 } });
    setGrams("100");
    setDraft({ name: query, cal: 0, protein: 0, carbs: 0, fat: 0 });
    setResults([]);
    setSearchError(null);
  }

  function updateGrams(g) {
    setGrams(g);
    if (!selected?.food) return;
    const factor = (Number(g) || 0) / 100;
    setDraft((d) => ({
      ...d,
      cal: Math.round(selected.base.cal * factor),
      protein: round1(selected.base.protein * factor),
      carbs: round1(selected.base.carbs * factor),
      fat: round1(selected.base.fat * factor),
    }));
  }

  function cancelSelection() {
    setSelected(null);
    setDraft(null);
  }

  function confirmAdd() {
    if (!draft?.name) return;
    onAdd({
      name: draft.name,
      cal: Number(draft.cal) || 0,
      protein: Number(draft.protein) || 0,
      carbs: Number(draft.carbs) || 0,
      fat: Number(draft.fat) || 0,
      grams: selected?.food ? Number(grams) || null : null,
    });
    setSelected(null);
    setDraft(null);
    setQuery("");
    setResults([]);
    setSearchError(null);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Card>
        <SectionLabel icon={<Apple size={14} />}>Budget remaining today</SectionLabel>
        <div style={{ display: "flex", gap: 20 }}>
          <div>
            <div style={{ fontSize: 11, color: "#8F8878" }}>Calories left</div>
            <div style={{ fontSize: 22, fontWeight: 700, fontFamily: "'Space Grotesk', sans-serif", color: calRemaining < 0 ? "#DB2777" : "#4F46E5" }}>
              {Math.round(calRemaining)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#8F8878" }}>Protein needed</div>
            <div style={{ fontSize: 22, fontWeight: 700, fontFamily: "'Space Grotesk', sans-serif", color: proteinRemaining > 0 ? "#D97706" : "#0D9488" }}>
              {proteinRemaining > 0 ? `${proteinRemaining.toFixed(0)}g` : "✓ hit"}
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <SectionLabel icon={<Apple size={14} />}>Search food (USDA FoodData Central)</SectionLabel>
        <div style={{ fontSize: 11, color: "#8F8878", marginBottom: 10, lineHeight: 1.5 }}>
          Values come from the USDA's official nutrition database (Foundation / SR Legacy / Survey entries are lab-analyzed and most reliable; Branded entries are manufacturer-submitted). Everything is per 100g — set the grams below to scale it, and you can always edit the numbers before adding.
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
          {QUICK_SEARCHES.map((q) => (
            <button
              key={q}
              onClick={() => { setQuery(q); runSearch(q); }}
              style={{ ...btnStyle("#EDE6D6"), color: "#2B2A26", border: "1px solid #DDD4C0", fontSize: 11 }}
            >
              {q}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <input
            style={inputStyle()}
            placeholder="e.g. grilled chicken breast"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") runSearch(); }}
          />
          <button style={btnStyle()} onClick={() => runSearch()} disabled={searching || !query.trim()}>
            {searching ? "…" : "Search"}
          </button>
        </div>

        <button
          onClick={() => setShowApiKeyField((s) => !s)}
          style={{ background: "none", border: "none", color: "#8F8878", fontSize: 11, textDecoration: "underline", cursor: "pointer", padding: 0 }}
        >
          {apiKey ? "Update your USDA API key" : "Using shared demo key (limited) — add your own free key"}
        </button>
        {showApiKeyField && (
          <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
            <input
              style={inputStyle()}
              placeholder="Paste your USDA FDC API key"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
            <div style={{ fontSize: 11, color: "#8F8878" }}>
              Free, instant signup at fdc.nal.usda.gov/api-key-signup. Without your own key you're sharing DEMO_KEY, which is capped at 30 searches/hour and 50/day.
            </div>
          </div>
        )}

        {searchError === "no-matches" && (
          <div style={{ marginTop: 10 }}>
            <Empty>No matches for "{query}".</Empty>
            <button onClick={addManually} style={{ ...btnStyle("#EDE6D6"), color: "#2B2A26", border: "1px solid #DDD4C0", fontSize: 12, marginTop: 6 }}>
              Add "{query}" manually instead
            </button>
          </div>
        )}
        {searchError && searchError !== "no-matches" && <Empty>{searchError}</Empty>}

        {results.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
            {results.map((food) => (
              <button
                key={food.fdcId}
                onClick={() => selectFood(food)}
                style={{
                  textAlign: "left",
                  background: "#FBF8F2",
                  border: "1px solid #E8E1D2",
                  borderRadius: 8,
                  padding: "8px 10px",
                  cursor: "pointer",
                  color: "#2B2A26",
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 600 }}>{food.description}</div>
                <div style={{ color: "#8F8878", fontSize: 11 }}>
                  {food.dataType}{food.brandOwner ? ` · ${food.brandOwner}` : ""} · {Math.round(extractMacros(food).cal)} kcal / 100g
                </div>
              </button>
            ))}
          </div>
        )}
      </Card>

      {selected && draft && (
        <Card>
          <SectionLabel icon={<Plus size={14} />}>{selected.food ? "Confirm & adjust" : "Manual entry"}</SectionLabel>
          {selected.food && (
            <div style={{ fontSize: 11, color: "#8F8878", marginBottom: 8 }}>
              Source: USDA FoodData Central — {selected.food.dataType}, per 100g. Adjust grams or edit any value if it looks off.
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <input
              style={inputStyle()}
              placeholder="Food name"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            {selected.food && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, color: "#8F8878", whiteSpace: "nowrap" }}>Grams</span>
                <input
                  style={inputStyle()}
                  type="number"
                  value={grams}
                  onChange={(e) => updateGrams(e.target.value)}
                />
              </div>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <LabeledNumberInput label="kcal" value={draft.cal} onChange={(v) => setDraft({ ...draft, cal: v })} />
              <LabeledNumberInput label="protein (g)" value={draft.protein} onChange={(v) => setDraft({ ...draft, protein: v })} />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <LabeledNumberInput label="carbs (g)" value={draft.carbs} onChange={(v) => setDraft({ ...draft, carbs: v })} />
              <LabeledNumberInput label="fat (g)" value={draft.fat} onChange={(v) => setDraft({ ...draft, fat: v })} />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button style={btnStyle()} onClick={confirmAdd}>Add to today</button>
              <button
                onClick={cancelSelection}
                style={{ ...btnStyle("#EDE6D6"), color: "#2B2A26", border: "1px solid #DDD4C0" }}
              >
                Cancel
              </button>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <SectionLabel icon={<Apple size={14} />}>Today's log ({foods.length})</SectionLabel>
        {foods.length === 0 && <Empty>Nothing logged yet today.</Empty>}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {foods.map((f, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, borderBottom: "1px solid #EDE6D6", paddingBottom: 8 }}>
              <div>
                <div>{f.name}{f.grams ? ` (${f.grams}g)` : ""}</div>
                <div style={{ color: "#8F8878", fontSize: 11 }}>
                  {f.cal} kcal · {f.protein}g protein · {f.carbs ?? 0}g carbs · {f.fat ?? 0}g fat
                </div>
              </div>
              <button onClick={() => onRemove(i)} style={{ background: "none", border: "none", color: "#78716C", cursor: "pointer" }}>
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function LabeledNumberInput({ label, value, onChange }) {
  return (
    <div style={{ flex: 1 }}>
      <div style={{ fontSize: 10, color: "#8F8878", marginBottom: 3 }}>{label}</div>
      <input
        style={inputStyle()}
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function ExerciseChecklist({ exercises, done, onToggle }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {exercises.map((ex) => (
        <button
          key={ex}
          onClick={() => onToggle(ex)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: done.includes(ex) ? "#E3F5F1" : "#FBF8F2",
            border: `1px solid ${done.includes(ex) ? "#0D9488" : "#E8E1D2"}`,
            borderRadius: 8,
            padding: "10px 12px",
            color: "#2B2A26",
            fontSize: 13,
            textAlign: "left",
            cursor: "pointer",
          }}
        >
          <div style={{ width: 18, height: 18, borderRadius: 5, border: `1px solid ${done.includes(ex) ? "#0D9488" : "#DDD4C0"}`, display: "flex", alignItems: "center", justifyContent: "center", background: done.includes(ex) ? "#0D9488" : "transparent", flexShrink: 0 }}>
            {done.includes(ex) && <Check size={12} color="#FFFFFF" />}
          </div>
          {ex}
        </button>
      ))}
    </div>
  );
}

function WorkoutTab({ todayWorkout, onSetType, onToggleExercise, workoutLog, todayPosture, onTogglePosture }) {
  const type = todayWorkout?.type;
  const done = todayWorkout?.done || [];
  const days = Object.keys(workoutLog).sort().reverse().slice(0, 10);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Card>
        <SectionLabel icon={<Dumbbell size={14} />}>Daily posture routine</SectionLabel>
        <div style={{ fontSize: 12, color: "#8F8878", marginBottom: 10, fontStyle: "italic" }}>
          Every day, including rest days — counteracts hours of sitting/screen time and reinforces the shoulder position your lifts are building.
        </div>
        <ExerciseChecklist exercises={DAILY_POSTURE} done={todayPosture} onToggle={onTogglePosture} />
      </Card>

      <Card>
        <SectionLabel icon={<Dumbbell size={14} />}>Today's session</SectionLabel>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
          {Object.entries(WORKOUT_TYPES).map(([id, w]) => (
            <button
              key={id}
              onClick={() => onSetType(id)}
              style={{
                ...btnStyle(type === id ? w.color : "#EDE6D6"),
                color: type === id ? "#FFFFFF" : "#2B2A26",
                border: type === id ? "none" : "1px solid #DDD4C0",
              }}
            >
              {w.label}
            </button>
          ))}
        </div>
        {type && (
          <div style={{ fontSize: 12, color: "#8F8878", marginBottom: 10, fontStyle: "italic" }}>
            {WORKOUT_TYPES[type].note}
          </div>
        )}
        {type && WORKOUT_TYPES[type].exercises.length > 0 && (
          <ExerciseChecklist exercises={WORKOUT_TYPES[type].exercises} done={done} onToggle={onToggleExercise} />
        )}
      </Card>

      <Card>
        <SectionLabel icon={<Dumbbell size={14} />}>Recent history</SectionLabel>
        {days.length === 0 && <Empty>No sessions logged yet.</Empty>}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {days.map((d) => {
            const w = workoutLog[d];
            const wt = WORKOUT_TYPES[w.type];
            return (
              <div key={d} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, borderBottom: "1px solid #EDE6D6", paddingBottom: 6 }}>
                <span style={{ color: "#8F8878" }}>{d}</span>
                <span style={{ color: wt?.color }}>{wt?.label}</span>
                <span style={{ color: "#8F8878" }}>{w.done.length}/{wt?.exercises.length || 0}</span>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function WhoopTab({ entries, onAdd, onDelete }) {
  const [form, setForm] = useState({ date: todayStr(), recovery: "", sleepHours: "", hrv: "", strain: "" });
  const chartData = entries.map((e) => ({ ...e, recovery: Number(e.recovery), sleepHours: Number(e.sleepHours) }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Card>
        <SectionLabel icon={<Plus size={14} />}>Log Whoop reading</SectionLabel>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <input style={inputStyle()} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          <div style={{ display: "flex", gap: 8 }}>
            <input style={inputStyle()} placeholder="Recovery %" type="number" value={form.recovery} onChange={(e) => setForm({ ...form, recovery: e.target.value })} />
            <input style={inputStyle()} placeholder="Sleep (hrs)" type="number" value={form.sleepHours} onChange={(e) => setForm({ ...form, sleepHours: e.target.value })} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input style={inputStyle()} placeholder="HRV" type="number" value={form.hrv} onChange={(e) => setForm({ ...form, hrv: e.target.value })} />
            <input style={inputStyle()} placeholder="Strain" type="number" value={form.strain} onChange={(e) => setForm({ ...form, strain: e.target.value })} />
          </div>
          <button
            style={btnStyle()}
            onClick={() => {
              if (!form.recovery) return;
              onAdd(form);
              setForm({ date: todayStr(), recovery: "", sleepHours: "", hrv: "", strain: "" });
            }}
          >
            Save reading
          </button>
        </div>
      </Card>

      {entries.length > 1 && (
        <Card>
          <SectionLabel icon={<TrendingUp size={14} />}>Recovery & sleep trend</SectionLabel>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={chartData}>
              <CartesianGrid stroke="#EDE6D6" />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#8F8878" }} />
              <YAxis tick={{ fontSize: 10, fill: "#8F8878" }} />
              <Tooltip contentStyle={{ background: "#FFFFFF", border: "1px solid #E8E1D2", fontSize: 12 }} />
              <Line type="monotone" dataKey="recovery" stroke="#0D9488" strokeWidth={2} dot={false} name="Recovery %" />
              <Line type="monotone" dataKey="sleepHours" stroke="#4F46E5" strokeWidth={2} dot={false} name="Sleep hrs" />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      )}

      <Card>
        <SectionLabel icon={<Moon size={14} />}>History ({entries.length})</SectionLabel>
        {entries.length === 0 && <Empty>No readings logged yet.</Empty>}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[...entries].reverse().map((e, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, borderBottom: "1px solid #EDE6D6", paddingBottom: 6 }}>
              <span style={{ color: "#8F8878" }}>{e.date}</span>
              <span>R {e.recovery}% · S {e.sleepHours}h · HRV {e.hrv} · Str {e.strain}</span>
              <button onClick={() => onDelete(entries.length - 1 - i)} style={{ background: "none", border: "none", color: "#78716C", cursor: "pointer" }}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function BodyTab({ entries, onAdd, onDelete }) {
  const [form, setForm] = useState({ date: todayStr(), weight: "", bodyFat: "", smm: "", visceralFat: "", inbodyScore: "" });
  const chartData = entries.map((e) => ({ ...e, bodyFat: Number(e.bodyFat), smm: Number(e.smm) }));
  const first = entries[0];
  const latest = entries[entries.length - 1];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {first && latest && entries.length > 1 && (
        <Card>
          <SectionLabel icon={<TrendingUp size={14} />}>Since first reading ({first.date})</SectionLabel>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
            <DeltaStat label="Body fat" from={first.bodyFat} to={latest.bodyFat} unit="%" lowerBetter />
            <DeltaStat label="SMM" from={first.smm} to={latest.smm} unit="kg" />
            <DeltaStat label="Weight" from={first.weight} to={latest.weight} unit="kg" />
          </div>
        </Card>
      )}

      <Card>
        <SectionLabel icon={<Plus size={14} />}>Log InBody reading</SectionLabel>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <input style={inputStyle()} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          <div style={{ display: "flex", gap: 8 }}>
            <input style={inputStyle()} placeholder="Weight (kg)" type="number" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} />
            <input style={inputStyle()} placeholder="Body fat %" type="number" value={form.bodyFat} onChange={(e) => setForm({ ...form, bodyFat: e.target.value })} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input style={inputStyle()} placeholder="SMM (kg)" type="number" value={form.smm} onChange={(e) => setForm({ ...form, smm: e.target.value })} />
            <input style={inputStyle()} placeholder="Visceral fat lvl" type="number" value={form.visceralFat} onChange={(e) => setForm({ ...form, visceralFat: e.target.value })} />
          </div>
          <input style={inputStyle()} placeholder="InBody score" type="number" value={form.inbodyScore} onChange={(e) => setForm({ ...form, inbodyScore: e.target.value })} />
          <button
            style={btnStyle()}
            onClick={() => {
              if (!form.weight || !form.bodyFat) return;
              onAdd(form);
              setForm({ date: todayStr(), weight: "", bodyFat: "", smm: "", visceralFat: "", inbodyScore: "" });
            }}
          >
            Save reading
          </button>
        </div>
      </Card>

      {entries.length > 1 && (
        <Card>
          <SectionLabel icon={<TrendingUp size={14} />}>Body fat % & SMM trend</SectionLabel>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={chartData}>
              <CartesianGrid stroke="#EDE6D6" />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#8F8878" }} />
              <YAxis tick={{ fontSize: 10, fill: "#8F8878" }} />
              <Tooltip contentStyle={{ background: "#FFFFFF", border: "1px solid #E8E1D2", fontSize: 12 }} />
              <Line type="monotone" dataKey="bodyFat" stroke="#DB2777" strokeWidth={2} dot={{ r: 3 }} name="Body fat %" />
              <Line type="monotone" dataKey="smm" stroke="#0D9488" strokeWidth={2} dot={{ r: 3 }} name="SMM kg" />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      )}

      <Card>
        <SectionLabel icon={<TrendingUp size={14} />}>History ({entries.length})</SectionLabel>
        {entries.length === 0 && <Empty>No readings yet — log your first InBody result to start the trend.</Empty>}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[...entries].reverse().map((e, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, borderBottom: "1px solid #EDE6D6", paddingBottom: 6 }}>
              <span style={{ color: "#8F8878" }}>{e.date}</span>
              <span>{e.weight}kg · BF {e.bodyFat}% · SMM {e.smm}kg · VF {e.visceralFat} · Score {e.inbodyScore}</span>
              <button onClick={() => onDelete(entries.length - 1 - i)} style={{ background: "none", border: "none", color: "#78716C", cursor: "pointer" }}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function DeltaStat({ label, from, to, unit, lowerBetter }) {
  const delta = (Number(to) - Number(from));
  const good = lowerBetter ? delta <= 0 : delta >= 0;
  return (
    <div>
      <div style={{ fontSize: 10, color: "#8F8878", textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 16, color: good ? "#0D9488" : "#DB2777" }}>
        {delta > 0 ? "+" : ""}{delta.toFixed(1)}{unit}
      </div>
    </div>
  );
}
