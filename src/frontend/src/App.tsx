import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Toaster } from "@/components/ui/sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  BarChart3,
  Calendar,
  Clock,
  Download,
  History,
  Loader2,
  RotateCcw,
  Save,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { HistoryEntry, backendInterface } from "./backend";
import { useActor } from "./hooks/useActor";

// ── Types ────────────────────────────────────────────────────────────────────

/** Един запис (snapshot) в историята на деня */
interface DayEntry {
  /** ISO timestamp на записването */
  savedAt: string;
  /** Оборот по времето на записването */
  value: number;
}

interface DayData {
  date: string; // "2026-03-01" through "2026-03-11"
  current: number | null;
  lastYear: number | null;
  savedAt: string | null; // ISO timestamp when current was last saved
  /** Пълна история на всички записи за деня */
  history: DayEntry[];
}

interface AppState {
  days: DayData[];
  totalLastYear: number | null;
  selectedDate: string;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const MARCH_DATES = Array.from({ length: 11 }, (_, i) => {
  const day = i + 1;
  return `2026-03-${String(day).padStart(2, "0")}`;
});

const STORAGE_KEY = "promo-tracker-2026";

// Миналогодишни стойности — зададени от системата, не се редактират
const LAST_YEAR_VALUES: Record<string, number> = {
  "2026-03-01": 5071.5,
  "2026-03-02": 5195.24,
  "2026-03-03": 10068.4,
  "2026-03-04": 2827.46,
  "2026-03-05": 1844.23,
  "2026-03-06": 1446.46,
  "2026-03-07": 1545.12,
  "2026-03-08": 1730.22,
  "2026-03-09": 1271.63,
  "2026-03-10": 4700.82,
  "2026-03-11": 3199.66,
};

const TOTAL_LAST_YEAR = 38900.6;

// Seed история за 1 март — записи от деня на старта
const SEED_MARCH1_HISTORY: DayEntry[] = [
  { savedAt: "2026-03-01T09:16:50.000Z", value: 1543.0 },
  { savedAt: "2026-03-01T09:23:00.000Z", value: 1552.0 },
  { savedAt: "2026-03-01T09:32:24.000Z", value: 1774.0 },
  { savedAt: "2026-03-01T09:36:23.000Z", value: 1860.0 },
  { savedAt: "2026-03-01T09:37:35.000Z", value: 1908.0 },
  { savedAt: "2026-03-01T09:40:02.000Z", value: 1938.0 },
  { savedAt: "2026-03-01T09:43:47.000Z", value: 1989.0 },
];

const DEFAULT_STATE: AppState = {
  days: MARCH_DATES.map((date) => {
    const history = date === "2026-03-01" ? SEED_MARCH1_HISTORY : [];
    const lastEntry = history.length > 0 ? history[history.length - 1] : null;
    return {
      date,
      current: lastEntry?.value ?? null,
      lastYear: LAST_YEAR_VALUES[date] ?? null,
      savedAt: lastEntry?.savedAt ?? null,
      history,
    };
  }),
  totalLastYear: TOTAL_LAST_YEAR,
  selectedDate: "2026-03-01",
};

// ── Backend helpers ───────────────────────────────────────────────────────────

function buildStateFromBackendData(
  backendData: Array<[string, Array<HistoryEntry>]>,
): AppState {
  const historyMap = new Map<string, DayEntry[]>();
  for (const [date, entries] of backendData) {
    historyMap.set(
      date,
      entries.map((e) => ({ savedAt: e.savedAt, value: e.value })),
    );
  }
  return {
    days: MARCH_DATES.map((date) => {
      let history = historyMap.get(date) ?? [];

      // Ако 1 март няма записи в бекенда, зареди seed данните
      if (date === "2026-03-01" && history.length === 0) {
        history = SEED_MARCH1_HISTORY;
      }

      const sorted = [...history].sort(
        (a, b) => new Date(a.savedAt).getTime() - new Date(b.savedAt).getTime(),
      );
      const lastEntry = sorted[sorted.length - 1] ?? null;
      return {
        date,
        current: lastEntry?.value ?? null,
        lastYear: LAST_YEAR_VALUES[date] ?? null,
        savedAt: lastEntry?.savedAt ?? null,
        history: sorted,
      };
    }),
    totalLastYear: TOTAL_LAST_YEAR,
    selectedDate: "2026-03-01",
  };
}

// ── Core Functions ────────────────────────────────────────────────────────────

function loadFromStorage(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const currentMap = new Map<string, number | null>();
    const savedAtMap = new Map<string, string | null>();
    const historyMap = new Map<string, DayEntry[]>();

    for (const d of parsed.days ?? []) {
      if (MARCH_DATES.includes(d.date)) {
        currentMap.set(
          d.date,
          typeof d.current === "number" ? d.current : null,
        );
        savedAtMap.set(
          d.date,
          typeof d.savedAt === "string" ? d.savedAt : null,
        );
        historyMap.set(d.date, Array.isArray(d.history) ? d.history : []);
      }
    }
    return {
      days: MARCH_DATES.map((date) => {
        const history = historyMap.get(date) ?? [];
        // Ако 1 март няма записи в localStorage, зареди seed данните
        const finalHistory =
          date === "2026-03-01" && history.length === 0
            ? SEED_MARCH1_HISTORY
            : history;
        const lastEntry =
          finalHistory.length > 0
            ? [...finalHistory].sort(
                (a, b) =>
                  new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime(),
              )[0]
            : null;
        return {
          date,
          current:
            currentMap.get(date) !== undefined
              ? (currentMap.get(date) ?? null)
              : (lastEntry?.value ?? null),
          lastYear: LAST_YEAR_VALUES[date] ?? null,
          savedAt:
            savedAtMap.get(date) !== undefined
              ? (savedAtMap.get(date) ?? null)
              : (lastEntry?.savedAt ?? null),
          history: finalHistory,
        };
      }),
      totalLastYear: TOTAL_LAST_YEAR,
      selectedDate: parsed.selectedDate ?? "2026-03-01",
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function saveToStorage(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function updateDay(
  state: AppState,
  date: string,
  current: number | null,
  savedAt: string | null = null,
): AppState {
  return {
    ...state,
    days: state.days.map((d) => {
      if (d.date !== date) return d;

      // Добавяме нов запис към историята само при реално запазване (current != null)
      const newHistory: DayEntry[] =
        current !== null && savedAt !== null
          ? [...d.history, { savedAt, value: current }]
          : d.history;

      return {
        ...d,
        current,
        lastYear: LAST_YEAR_VALUES[date] ?? null,
        savedAt,
        history: newHistory,
      };
    }),
  };
}

function clearDay(state: AppState, date: string): AppState {
  return {
    ...state,
    days: state.days.map((d) =>
      d.date === date ? { ...d, current: null, savedAt: null, history: [] } : d,
    ),
  };
}

function computeDayPercent(
  current: number | null,
  lastYear: number | null,
): number | null {
  if (lastYear === null || lastYear === 0) return null;
  if (current === null) return null;
  return (current / lastYear) * 100;
}

function computeTotalCurrent(days: DayData[]): number {
  return days.reduce((sum, d) => sum + (d.current ?? 0), 0);
}

function computeTotalPercent(
  totalCurrent: number,
  totalLastYear: number | null,
): number | null {
  if (totalLastYear === null || totalLastYear === 0) return null;
  return (totalCurrent / totalLastYear) * 100;
}

// ── Formatting ─────────────────────────────────────────────────────────────────

const currencyFmt = new Intl.NumberFormat("bg-BG", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatCurrency(value: number | null): string {
  if (value === null) return "—";
  return `${currencyFmt.format(value)} €`;
}

function formatPercent(value: number | null): string {
  if (value === null) return "N/A";
  return `${value.toFixed(1)}%`;
}

function formatDateLabel(dateStr: string): string {
  const day = Number.parseInt(dateStr.split("-")[2], 10);
  const months = [
    "",
    "яну",
    "фев",
    "мар",
    "апр",
    "май",
    "юни",
    "юли",
    "авг",
    "сеп",
    "окт",
    "ное",
    "дек",
  ];
  const month = Number.parseInt(dateStr.split("-")[1], 10);
  return `${day} ${months[month]}`;
}

function formatDateFull(dateStr: string): string {
  const day = Number.parseInt(dateStr.split("-")[2], 10);
  const monthNames = [
    "",
    "януари",
    "февруари",
    "март",
    "април",
    "май",
    "юни",
    "юли",
    "август",
    "септември",
    "октомври",
    "ноември",
    "декември",
  ];
  const month = Number.parseInt(dateStr.split("-")[1], 10);
  return `${day} ${monthNames[month]}`;
}

function formatSavedAt(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleString("bg-BG", {
      timeZone: "Europe/Sofia",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

/** Форматира само часа (ЧЧ:ММ) в Sofia timezone */
function formatTimeOnly(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString("bg-BG", {
      timeZone: "Europe/Sofia",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

/** Форматира дата + час в Sofia timezone */
function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("bg-BG", {
      timeZone: "Europe/Sofia",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "—";
  }
}

// ── Sub-components ─────────────────────────────────────────────────────────────

interface ProgressBarProps {
  percent: number | null;
  label?: string;
}

function ProgressBar({ percent, label }: ProgressBarProps) {
  const isNull = percent === null;
  const isOver = !isNull && percent >= 100;
  const visualWidth = isNull ? 0 : Math.min(percent, 100);

  return (
    <div className="space-y-2">
      <div className="progress-bar-track">
        <div
          className={`progress-bar-fill ${isOver ? "over-target" : ""}`}
          style={{ width: `${visualWidth}%` }}
        />
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground font-mono tabular-nums">
          {label}
        </span>
        <div className="flex items-center gap-2">
          {isOver && (
            <Badge className="bg-success text-success-foreground text-xs py-0 px-2 h-5 gap-1">
              <TrendingUp className="w-3 h-3" />
              над миналогодишното
            </Badge>
          )}
          {!isNull && !isOver && percent < 50 && (
            <Badge
              variant="destructive"
              className="text-xs py-0 px-2 h-5 gap-1"
            >
              <TrendingDown className="w-3 h-3" />
              под 50%
            </Badge>
          )}
          <span
            className={`text-sm font-bold font-display tabular-nums ${
              isOver
                ? "text-success"
                : isNull
                  ? "text-muted-foreground"
                  : "text-foreground"
            }`}
          >
            {formatPercent(percent)}
          </span>
        </div>
      </div>
    </div>
  );
}

interface StatRowProps {
  label: string;
  value: string;
  dim?: boolean;
}

function StatRow({ label, value, dim }: StatRowProps) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <span
        className={`text-sm ${dim ? "text-muted-foreground" : "text-foreground/70"}`}
      >
        {label}
      </span>
      <span
        className={`text-sm font-semibold tabular-nums font-display ${
          dim ? "text-muted-foreground" : "text-foreground"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

/** История на записите за избрания ден */
interface DayHistoryProps {
  day: DayData;
}

function DayHistory({ day }: DayHistoryProps) {
  if (day.history.length === 0) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground text-sm py-3 px-1">
        <Clock className="w-4 h-4 opacity-50" />
        <span>Няма записи за {formatDateFull(day.date)}</span>
      </div>
    );
  }

  // Сортираме хронологично
  const sorted = [...day.history].sort(
    (a, b) => new Date(a.savedAt).getTime() - new Date(b.savedAt).getTime(),
  );

  return (
    <div className="space-y-1">
      {sorted.map((entry, idx) => {
        const isLast = idx === sorted.length - 1;
        const lyValue = LAST_YEAR_VALUES[day.date] ?? null;
        const pct = computeDayPercent(entry.value, lyValue);
        const isOver = pct !== null && pct >= 100;

        return (
          <div
            key={entry.savedAt}
            className={`flex items-center justify-between rounded-md px-3 py-2 text-sm transition-colors ${
              isLast
                ? "bg-primary/10 border border-primary/20"
                : "bg-muted/40 border border-transparent"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Clock
                className={`w-3.5 h-3.5 shrink-0 ${isLast ? "text-primary" : "text-muted-foreground"}`}
              />
              <span
                className={`font-mono tabular-nums text-xs ${isLast ? "text-primary font-semibold" : "text-muted-foreground"}`}
              >
                {formatDateTime(entry.savedAt)}
              </span>
              {isLast && (
                <span className="text-[10px] text-primary/70 uppercase tracking-wide shrink-0">
                  последен
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span
                className={`font-mono tabular-nums font-semibold ${isLast ? "text-foreground" : "text-foreground/80"}`}
              >
                {formatCurrency(entry.value)}
              </span>
              {pct !== null && (
                <span
                  className={`text-xs font-mono tabular-nums ${
                    isOver
                      ? "text-success font-bold"
                      : pct < 50
                        ? "text-destructive"
                        : pct < 80
                          ? "text-warning"
                          : "text-foreground/60"
                  }`}
                >
                  {formatPercent(pct)}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Password Gate ─────────────────────────────────────────────────────────────

const PASSWORD = "1234";
const AUTH_KEY = "promo-tracker-auth";

function PasswordGate({ onUnlock }: { onUnlock: () => void }) {
  const [input, setInput] = useState("");
  const [error, setError] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (input === PASSWORD) {
      sessionStorage.setItem(AUTH_KEY, "1");
      onUnlock();
    } else {
      setError(true);
      setInput("");
      setTimeout(() => setError(false), 2000);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <Toaster position="top-right" theme="dark" />
      <Card className="w-full max-w-sm shadow-card border-border">
        <CardHeader className="pb-4 text-center">
          <div className="w-12 h-12 rounded-xl bg-primary/20 flex items-center justify-center mx-auto mb-3">
            <BarChart3 className="w-6 h-6 text-primary" />
          </div>
          <CardTitle className="font-display text-xl">Промо Трекер</CardTitle>
          <p className="text-sm text-muted-foreground">
            Въведи паролата за достъп
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-3">
            <Input
              type="password"
              placeholder="Парола"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className={`bg-input border-border font-mono text-center text-lg tracking-widest ${error ? "border-destructive" : ""}`}
              autoFocus
            />
            {error && (
              <p className="text-xs text-destructive text-center">
                Грешна парола. Опитай отново.
              </p>
            )}
            <Button
              type="submit"
              className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
            >
              Влез
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Main App ───────────────────────────────────────────────────────────────────

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem(AUTH_KEY) === "1";
  });

  if (!isAuthenticated) {
    return <PasswordGate onUnlock={() => setIsAuthenticated(true)} />;
  }

  return <AuthenticatedApp />;
}

function AuthenticatedApp() {
  const { actor, isFetching: isActorFetching } = useActor();
  const [state, setState] = useState<AppState>(() => loadFromStorage());
  const [currentInput, setCurrentInput] = useState<string>("");
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasLoadedFromBackend = useRef(false);

  // Load data from backend once actor is ready
  useEffect(() => {
    if (isActorFetching || !actor) return;
    if (hasLoadedFromBackend.current) return;
    hasLoadedFromBackend.current = true;

    async function loadFromBackend(a: backendInterface) {
      try {
        const backendData = await a.getAllData();
        const march1Entries = backendData.find(([d]) => d === "2026-03-01");

        // Ако 1 март няма записи в бекенда, синхронизираме seed данните
        if (!march1Entries || march1Entries[1].length === 0) {
          const seedOps = SEED_MARCH1_HISTORY.map((e) =>
            a.saveDayEntry("2026-03-01", e.value, e.savedAt),
          );
          await Promise.all(seedOps);
          // Reload after seeding
          const freshData = await a.getAllData();
          const newState = buildStateFromBackendData(freshData);
          const localState = loadFromStorage();
          newState.selectedDate = localState.selectedDate;
          setState(newState);
          saveToStorage(newState);
          const selDay = newState.days.find(
            (d) => d.date === newState.selectedDate,
          );
          setCurrentInput(
            selDay?.current !== null && selDay?.current !== undefined
              ? String(selDay.current)
              : "",
          );
        } else {
          const newState = buildStateFromBackendData(backendData);
          // Preserve selectedDate from localStorage if available
          const localState = loadFromStorage();
          newState.selectedDate = localState.selectedDate;
          setState(newState);
          saveToStorage(newState);
          // Sync current input for selected day
          const selDay = newState.days.find(
            (d) => d.date === newState.selectedDate,
          );
          setCurrentInput(
            selDay?.current !== null && selDay?.current !== undefined
              ? String(selDay.current)
              : "",
          );
        }
      } catch (err) {
        console.error("Backend load failed:", err);
        toast.warning(
          "Не може да се свърже с облака — показват се локални данни",
        );
        // Fall back to localStorage (already loaded in initial state)
      } finally {
        setIsLoading(false);
      }
    }
    loadFromBackend(actor);
  }, [actor, isActorFetching]);

  /** Refresh state from backend after mutations */
  const refreshFromBackend = useCallback(async (): Promise<void> => {
    if (!actor) return;
    try {
      const backendData = await actor.getAllData();
      setState((prev) => {
        const newState = buildStateFromBackendData(backendData);
        newState.selectedDate = prev.selectedDate;
        saveToStorage(newState);
        return newState;
      });
    } catch (err) {
      console.error("Backend refresh failed:", err);
    }
  }, [actor]);

  // Sync inputs when selected date changes
  const handleDateChange = useCallback(
    (date: string) => {
      const day = state.days.find((d) => d.date === date);
      setCurrentInput(
        day?.current !== null && day?.current !== undefined
          ? String(day.current)
          : "",
      );
      setState((prev) => {
        const next = { ...prev, selectedDate: date };
        saveToStorage(next);
        return next;
      });
    },
    [state.days],
  );

  const selectedDay = state.days.find((d) => d.date === state.selectedDate);

  const parseNum = (s: string): number | null => {
    const v = Number.parseFloat(s.replace(",", ".").trim());
    return Number.isNaN(v) ? null : v;
  };

  const handleSaveDay = async () => {
    const current = parseNum(currentInput);
    if (current === null) {
      toast.error("Въведи валидна стойност преди запазване");
      return;
    }
    const savedAt = new Date().toISOString();

    // Optimistic local update first (fast UI)
    const next = updateDay(state, state.selectedDate, current, savedAt);
    setState(next);
    saveToStorage(next);

    setIsSaving(true);
    try {
      if (actor) {
        await actor.saveDayEntry(state.selectedDate, current, savedAt);
        await refreshFromBackend();
      }
      toast.success(
        `Записано: ${formatCurrency(current)} — ${formatTimeOnly(savedAt)}`,
      );
    } catch (err) {
      console.error("Backend save failed:", err);
      toast.warning(
        `Записано локално: ${formatCurrency(current)} — синхронизацията с облака се провали`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearDay = async () => {
    const dateToRemove = state.selectedDate;

    // Optimistic local update
    const next = clearDay(state, dateToRemove);
    setState(next);
    saveToStorage(next);
    setCurrentInput("");

    try {
      if (actor) {
        await actor.clearDay(dateToRemove);
        await refreshFromBackend();
      }
      toast.info(
        `Денят ${formatDateFull(dateToRemove)} е изчистен (включително историята)`,
      );
    } catch (err) {
      console.error("Backend clearDay failed:", err);
      toast.warning("Изчистено локално — синхронизацията с облака се провали");
    }
  };

  const handleResetAll = async () => {
    setState(DEFAULT_STATE);
    saveToStorage(DEFAULT_STATE);
    setCurrentInput("");
    setResetDialogOpen(false);

    try {
      if (actor) {
        await actor.resetAll();
        await refreshFromBackend();
      }
      toast.info("Всички данни са нулирани");
    } catch (err) {
      console.error("Backend resetAll failed:", err);
      toast.warning("Нулирано локално — синхронизацията с облака се провали");
    }
  };

  const handleExportJSON = () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "promo-tracker-2026.json";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("JSON файлът е изтеглен");
  };

  const handleExportCSV = () => {
    // Основна таблица
    const mainHeader =
      "Дата,Оборот тази година,Оборот миналата година,Дневен %,Последно запазено\n";
    const mainRows = state.days
      .map((d) => {
        const pct = computeDayPercent(d.current, d.lastYear);
        return [
          d.date,
          d.current !== null ? d.current.toFixed(2) : "",
          d.lastYear !== null ? d.lastYear.toFixed(2) : "",
          pct !== null ? pct.toFixed(1) : "",
          d.savedAt ? formatDateTime(d.savedAt) : "",
        ].join(",");
      })
      .join("\n");

    // История
    const histHeader =
      "\n\nИстория на записите\nДата,Час на запис,Оборот,Дневен %\n";
    const histRows = state.days
      .flatMap((d) =>
        d.history.map((e) => {
          const pct = computeDayPercent(e.value, d.lastYear);
          return [
            d.date,
            formatDateTime(e.savedAt),
            e.value.toFixed(2),
            pct !== null ? pct.toFixed(1) : "",
          ].join(",");
        }),
      )
      .join("\n");

    const csv = mainHeader + mainRows + histHeader + histRows;
    const blob = new Blob([`\uFEFF${csv}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "promo-tracker-2026.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV файлът е изтеглен (включва историята)");
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(
          ev.target?.result as string,
        ) as Partial<AppState>;
        if (!Array.isArray(parsed.days)) throw new Error("Invalid format");
        const currentMap = new Map<string, number | null>();
        const savedAtMap = new Map<string, string | null>();
        const historyMap = new Map<string, DayEntry[]>();
        for (const d of parsed.days) {
          if (MARCH_DATES.includes(d.date)) {
            currentMap.set(
              d.date,
              typeof d.current === "number" ? d.current : null,
            );
            savedAtMap.set(
              d.date,
              typeof d.savedAt === "string" ? d.savedAt : null,
            );
            historyMap.set(d.date, Array.isArray(d.history) ? d.history : []);
          }
        }
        const newState: AppState = {
          days: MARCH_DATES.map((date) => ({
            date,
            current: currentMap.get(date) ?? null,
            lastYear: LAST_YEAR_VALUES[date] ?? null,
            savedAt: savedAtMap.get(date) ?? null,
            history: historyMap.get(date) ?? [],
          })),
          totalLastYear: TOTAL_LAST_YEAR,
          selectedDate: parsed.selectedDate ?? "2026-03-01",
        };
        setState(newState);
        saveToStorage(newState);
        const selDay = newState.days.find(
          (d) => d.date === newState.selectedDate,
        );
        setCurrentInput(
          selDay?.current !== null && selDay?.current !== undefined
            ? String(selDay.current)
            : "",
        );

        // Sync to backend: reset all, then replay every history entry
        try {
          if (actor) {
            await actor.resetAll();
            const saveOps: Promise<void>[] = [];
            for (const d of newState.days) {
              for (const entry of d.history) {
                saveOps.push(
                  actor.saveDayEntry(d.date, entry.value, entry.savedAt),
                );
              }
            }
            await Promise.all(saveOps);
            await refreshFromBackend();
            toast.success("Данните са импортирани и синхронизирани с облака");
          } else {
            toast.success(
              "Данните са импортирани успешно (включително историята)",
            );
          }
        } catch {
          toast.warning(
            "Импортирано локално — синхронизацията с облака се провали",
          );
        }
      } catch {
        toast.error("Грешка при импорта — невалиден JSON файл");
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    reader.readAsText(file);
  };

  // Computed values
  const totalCurrent = computeTotalCurrent(state.days);
  const totalPercent = computeTotalPercent(totalCurrent, state.totalLastYear);
  const dayPercent = computeDayPercent(
    selectedDay?.current ?? null,
    selectedDay?.lastYear ?? null,
  );

  const daysWithData = state.days.filter((d) => d.current !== null).length;
  const totalEntries = state.days.reduce((sum, d) => sum + d.history.length, 0);

  // Loading screen while fetching from backend
  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Toaster position="top-right" theme="dark" />
        <div className="flex flex-col items-center gap-4 text-center px-4">
          <div className="w-12 h-12 rounded-xl bg-primary/20 flex items-center justify-center">
            <BarChart3 className="w-6 h-6 text-primary" />
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2 justify-center">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              <p className="text-sm font-medium text-foreground">
                Зареждане на данни от облака…
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              Промо Трекер · 1–11 март 2026
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background bg-grid">
      <Toaster position="top-right" theme="dark" />

      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-md bg-primary/20 flex items-center justify-center">
              <BarChart3 className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold leading-tight text-foreground">
                Промо Трекер
              </h1>
              <p className="text-xs text-muted-foreground leading-tight">
                Промоция 1–11 март 2026
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs gap-1 hidden sm:flex">
              <Calendar className="w-3 h-3" />
              {daysWithData}/11 дни
            </Badge>
            {totalEntries > 0 && (
              <Badge variant="outline" className="text-xs gap-1 hidden sm:flex">
                <History className="w-3 h-3" />
                {totalEntries} записа
              </Badge>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Date Selector */}
        <Card className="shadow-card border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
              <span className="text-sm font-medium text-foreground/70 shrink-0">
                Избери дата:
              </span>
              <Select
                value={state.selectedDate}
                onValueChange={handleDateChange}
              >
                <SelectTrigger className="w-full sm:w-48 bg-input border-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MARCH_DATES.map((date) => {
                    const day = state.days.find((d) => d.date === date);
                    const hasData = day?.current !== null;
                    const entryCount = day?.history.length ?? 0;
                    return (
                      <SelectItem key={date} value={date}>
                        <span className="flex items-center gap-2">
                          {formatDateFull(date)}
                          {hasData && (
                            <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block" />
                          )}
                          {entryCount > 1 && (
                            <span className="text-[10px] text-muted-foreground tabular-nums">
                              {entryCount}×
                            </span>
                          )}
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground sm:ml-2">
                Точки = въведени данни · ×N = брой записа
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Two-column layout */}
        <div className="dashboard-grid">
          {/* Daily Progress */}
          <Card className="shadow-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="font-display text-base flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-primary/15 flex items-center justify-center">
                  <TrendingUp className="w-3.5 h-3.5 text-primary" />
                </span>
                Дневен прогрес
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                {formatDateFull(state.selectedDate)} 2026
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Inputs */}
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="current-day-input"
                    className="text-xs font-medium text-foreground/70 uppercase tracking-wide"
                  >
                    Текущ оборот за деня (€)
                  </label>
                  <Input
                    id="current-day-input"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={currentInput}
                    onChange={(e) => setCurrentInput(e.target.value)}
                    className="bg-input border-border font-mono text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-foreground/70 uppercase tracking-wide">
                    Оборот миналата година (€)
                  </p>
                  <div className="flex items-center h-9 px-3 rounded-md border border-border bg-muted/40 font-mono text-sm tabular-nums text-muted-foreground select-none cursor-default">
                    {formatCurrency(selectedDay?.lastYear ?? null)}
                  </div>
                  <p className="text-[11px] text-muted-foreground/60">
                    Стойността е предварително зададена и не може да се
                    редактира
                  </p>
                </div>
              </div>

              <Separator className="bg-border" />

              {/* Stats */}
              <div className="space-y-0.5">
                <StatRow
                  label="Тази година"
                  value={formatCurrency(selectedDay?.current ?? null)}
                />
                <StatRow
                  label="Миналата година"
                  value={formatCurrency(selectedDay?.lastYear ?? null)}
                  dim
                />
              </div>

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <ProgressBar
                  percent={dayPercent}
                  label={
                    selectedDay?.current != null &&
                    selectedDay?.lastYear != null
                      ? `${formatCurrency(selectedDay.current)} / ${formatCurrency(selectedDay.lastYear)}`
                      : "Няма въведени данни"
                  }
                />
                <p className="text-xs text-muted-foreground">
                  % = текущ оборот / оборот миналата година × 100
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  onClick={handleSaveDay}
                  disabled={isSaving}
                  className="flex-1 sm:flex-none gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  {isSaving ? "Запазване…" : "Запази деня"}
                </Button>
                <Button
                  variant="outline"
                  onClick={handleClearDay}
                  className="gap-2 border-border"
                >
                  <Trash2 className="w-4 h-4" />
                  Изчисти деня
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => setResetDialogOpen(true)}
                  className="gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  Нулирай всичко
                </Button>
              </div>
              {selectedDay?.savedAt && (
                <p className="text-[11px] text-muted-foreground flex items-center gap-1 pt-0.5">
                  <span className="opacity-60">Последно запазено:</span>
                  <span className="font-mono tabular-nums">
                    {formatSavedAt(selectedDay.savedAt)}
                  </span>
                </p>
              )}
            </CardContent>
          </Card>

          {/* Total Promotion Progress */}
          <Card className="shadow-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="font-display text-base flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-success/15 flex items-center justify-center">
                  <BarChart3 className="w-3.5 h-3.5 text-success" />
                </span>
                Общ прогрес на промоцията
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Акумулиран оборот 1–11 март 2026
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Total last year — read-only */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-foreground/70 uppercase tracking-wide">
                  Общ оборот миналата година (€)
                </p>
                <div className="flex items-center h-9 px-3 rounded-md border border-border bg-muted/40 font-mono text-sm tabular-nums text-muted-foreground select-none cursor-default">
                  {formatCurrency(TOTAL_LAST_YEAR)}
                </div>
                <p className="text-[11px] text-muted-foreground/60">
                  Стойността е предварително зададена и не може да се редактира
                </p>
              </div>

              <Separator className="bg-border" />

              {/* Stats */}
              <div className="space-y-0.5">
                <StatRow
                  label="Акумулиран оборот тази година"
                  value={formatCurrency(totalCurrent)}
                />
                <StatRow
                  label="Общ оборот миналата година"
                  value={formatCurrency(state.totalLastYear)}
                  dim
                />
                <StatRow
                  label="Въведени дни"
                  value={`${daysWithData} / 11`}
                  dim
                />
              </div>

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <ProgressBar
                  percent={totalPercent}
                  label={
                    state.totalLastYear !== null
                      ? `${formatCurrency(totalCurrent)} / ${formatCurrency(state.totalLastYear)}`
                      : "Въведи общ оборот за миналата година"
                  }
                />
                <p className="text-xs text-muted-foreground">
                  % = акумулиран оборот / общ оборот миналата година × 100
                </p>
              </div>

              {/* Per-day mini sparkline */}
              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-medium text-foreground/70 uppercase tracking-wide">
                  Дневен преглед
                </p>
                <div className="flex items-end gap-1 h-12">
                  {state.days.map((d) => {
                    const pct = computeDayPercent(d.current, d.lastYear);
                    const height =
                      d.current !== null
                        ? Math.max(
                            4,
                            Math.min(
                              100,
                              (d.current /
                                (state.totalLastYear ?? d.current ?? 1)) *
                                11 *
                                100,
                            ),
                          )
                        : 0;
                    const isSelected = d.date === state.selectedDate;
                    const isOver = pct !== null && pct >= 100;
                    return (
                      <button
                        type="button"
                        key={d.date}
                        className="flex-1 flex flex-col items-center gap-0.5 cursor-pointer bg-transparent border-0 p-0"
                        onClick={() => handleDateChange(d.date)}
                        title={`${formatDateFull(d.date)}: ${formatCurrency(d.current)}`}
                      >
                        <div
                          className="w-full flex items-end"
                          style={{ height: "36px" }}
                        >
                          <div
                            className={`w-full rounded-sm transition-all ${
                              d.current === null
                                ? "bg-border"
                                : isOver
                                  ? "bg-success"
                                  : isSelected
                                    ? "bg-primary"
                                    : "bg-primary/50"
                            } ${isSelected ? "opacity-100" : "opacity-75 hover:opacity-100"}`}
                            style={{
                              height: d.current !== null ? `${height}%` : "4px",
                            }}
                          />
                        </div>
                        <span
                          className={`text-[9px] tabular-nums ${
                            isSelected
                              ? "text-primary font-bold"
                              : "text-muted-foreground"
                          }`}
                        >
                          {Number.parseInt(d.date.split("-")[2], 10)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ── История на избрания ден ── */}
        <Card className="shadow-card border-border">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="font-display text-base flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-accent/50 flex items-center justify-center">
                  <History className="w-3.5 h-3.5 text-foreground/70" />
                </span>
                История на записите — {formatDateFull(state.selectedDate)}
              </CardTitle>
              {selectedDay && selectedDay.history.length > 0 && (
                <Badge variant="outline" className="text-xs gap-1">
                  <Clock className="w-3 h-3" />
                  {selectedDay.history.length}{" "}
                  {selectedDay.history.length === 1 ? "запис" : "записа"}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Всяко натискане на "Запази деня" добавя ред тук — така можеш да
              виждаш как се е движил оборотът в рамките на деня
            </p>
          </CardHeader>
          <CardContent>
            {selectedDay ? (
              <DayHistory day={selectedDay} />
            ) : (
              <p className="text-sm text-muted-foreground">Избери дата</p>
            )}
          </CardContent>
        </Card>

        {/* Data Table */}
        <Card className="shadow-card border-border">
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <CardTitle className="font-display text-base">
                Таблица на данните
              </CardTitle>
              {/* Export / Import */}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportJSON}
                  className="gap-1.5 text-xs border-border"
                >
                  <Download className="w-3.5 h-3.5" />
                  JSON
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportCSV}
                  className="gap-1.5 text-xs border-border"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="gap-1.5 text-xs border-border"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Импорт JSON
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={handleImportJSON}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground pl-4">
                      Дата
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right">
                      Тази година
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right">
                      Миналата година
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right">
                      Дневен %
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right">
                      Записа
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right pr-4">
                      Последно запазено
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {state.days.map((d) => {
                    const pct = computeDayPercent(d.current, d.lastYear);
                    const isSelected = d.date === state.selectedDate;
                    const isOver = pct !== null && pct >= 100;

                    return (
                      <TableRow
                        key={d.date}
                        className={`border-border cursor-pointer transition-colors ${
                          isSelected
                            ? "row-selected hover:bg-primary/15"
                            : "hover:bg-accent/50"
                        }`}
                        onClick={() => handleDateChange(d.date)}
                      >
                        <TableCell className="pl-4 py-2.5">
                          <span
                            className={`text-sm font-medium font-display ${
                              isSelected ? "text-primary" : "text-foreground"
                            }`}
                          >
                            {formatDateLabel(d.date)}
                          </span>
                          {isSelected && (
                            <span className="ml-2 text-[10px] text-primary/70 uppercase tracking-wide">
                              избран
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right py-2.5">
                          <span className="text-sm tabular-nums font-mono text-foreground">
                            {formatCurrency(d.current)}
                          </span>
                        </TableCell>
                        <TableCell className="text-right py-2.5">
                          <span className="text-sm tabular-nums font-mono text-muted-foreground">
                            {formatCurrency(d.lastYear)}
                          </span>
                        </TableCell>
                        <TableCell className="text-right py-2.5">
                          <div className="flex items-center justify-end gap-2">
                            {isOver && (
                              <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" />
                            )}
                            <span
                              className={`text-sm tabular-nums font-semibold font-display ${
                                isOver
                                  ? "text-success"
                                  : pct === null
                                    ? "text-muted-foreground"
                                    : pct < 50
                                      ? "text-destructive"
                                      : pct < 80
                                        ? "text-warning"
                                        : "text-foreground"
                              }`}
                            >
                              {formatPercent(pct)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right py-2.5">
                          <span className="text-xs tabular-nums font-mono text-muted-foreground">
                            {d.history.length > 0 ? (
                              <span className="flex items-center justify-end gap-1">
                                <History className="w-3 h-3" />
                                {d.history.length}
                              </span>
                            ) : (
                              "—"
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="text-right pr-4 py-2.5">
                          <span className="text-xs tabular-nums font-mono text-muted-foreground">
                            {formatSavedAt(d.savedAt)}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Table footer totals */}
            <div className="border-t border-border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-muted/30">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Общо
              </span>
              <div className="flex flex-wrap gap-4 sm:gap-6">
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">
                    Акумулиран оборот
                  </p>
                  <p className="text-sm font-bold tabular-nums font-display text-foreground">
                    {formatCurrency(totalCurrent)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">
                    Миналата година
                  </p>
                  <p className="text-sm font-bold tabular-nums font-display text-muted-foreground">
                    {formatCurrency(state.totalLastYear)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Общ %</p>
                  <p
                    className={`text-sm font-bold tabular-nums font-display ${
                      totalPercent !== null && totalPercent >= 100
                        ? "text-success"
                        : "text-foreground"
                    }`}
                  >
                    {formatPercent(totalPercent)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Общо записа</p>
                  <p className="text-sm font-bold tabular-nums font-display text-foreground">
                    {totalEntries}
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Footer */}
        <footer className="text-center py-4">
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()}.{" "}
            <a
              href={`https://caffeine.ai?utm_source=caffeine-footer&utm_medium=referral&utm_content=${encodeURIComponent(
                window.location.hostname,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground transition-colors"
            >
              Built with ♥ using caffeine.ai
            </a>
          </p>
        </footer>
      </main>

      {/* Reset Confirmation Dialog */}
      <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle className="font-display">
              Нулиране на всички данни
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Това ще изтрие всички въведени данни и цялата история на записите.
              Действието не може да бъде отменено.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setResetDialogOpen(false)}
              className="border-border"
            >
              Отказ
            </Button>
            <Button variant="destructive" onClick={handleResetAll}>
              <RotateCcw className="w-4 h-4 mr-2" />
              Нулирай всичко
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
