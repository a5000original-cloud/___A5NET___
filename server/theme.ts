// Оформление сети зависит от сезона и праздников.
// Праздник включается за 5 дней до даты и держится в сам день, потом возвращается сезон.
export const HOLIDAY_LEAD_DAYS = 5;

export type SeasonKey = 'winter' | 'spring' | 'summer' | 'autumn';
export type ThemeKind = 'season' | 'holiday';

export interface HolidayDef {
  key: string;
  label: string;
  month: number;
  day: number;
}

export interface ThemeInfo {
  key: string;
  label: string;
  kind: ThemeKind;
  season: SeasonKey;
  daysLeft: number | null;
}

export const HOLIDAYS: HolidayDef[] = [
  { key: 'new_year', label: 'Новый год', month: 1, day: 1 },
  { key: 'christmas', label: 'Рождество', month: 1, day: 7 },
  { key: 'defender', label: 'День защитника Отечества', month: 2, day: 23 },
  { key: 'women', label: '8 Марта', month: 3, day: 8 },
  { key: 'labour', label: 'Праздник весны и труда', month: 5, day: 1 },
  { key: 'victory', label: 'День Победы', month: 5, day: 9 },
  { key: 'russia', label: 'День России', month: 6, day: 12 },
  { key: 'halloween', label: 'Хэллоуин', month: 10, day: 31 },
  { key: 'unity', label: 'День народного единства', month: 11, day: 4 },
];

const SEASON_LABELS: Record<SeasonKey, string> = {
  winter: 'Зима',
  spring: 'Весна',
  summer: 'Лето',
  autumn: 'Осень',
};

export function seasonForMonth(month: number): SeasonKey {
  if (month === 12 || month === 1 || month === 2) return 'winter';
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  return 'autumn';
}

const DAY_MS = 24 * 60 * 60 * 1000;

function dayNumber(year: number, month: number, day: number): number {
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
}

// Календарный день без времени: так границы не зависят от часового пояса вызывающего.
export function themeForDay(year: number, month: number, day: number): ThemeInfo {
  const season = seasonForMonth(month);
  const today = dayNumber(year, month, day);
  let best: { holiday: HolidayDef; daysLeft: number } | null = null;
  for (const holiday of HOLIDAYS) {
    // Год и следующий год: окно праздника может пересекать границу года.
    for (const candidateYear of [year, year + 1]) {
      const daysLeft = dayNumber(candidateYear, holiday.month, holiday.day) - today;
      if (daysLeft < 0 || daysLeft > HOLIDAY_LEAD_DAYS) continue;
      if (!best || daysLeft < best.daysLeft) best = { holiday, daysLeft };
    }
  }
  if (best) {
    return {
      key: best.holiday.key,
      label: best.holiday.label,
      kind: 'holiday',
      season,
      daysLeft: best.daysLeft,
    };
  }
  return { key: season, label: SEASON_LABELS[season], kind: 'season', season, daysLeft: null };
}

// Москва живёт по UTC+3 без перехода на летнее время: сдвиг фиксированный.
export function themeForDate(date: Date, offsetMinutes = 180): ThemeInfo {
  const shifted = new Date(date.getTime() + offsetMinutes * 60 * 1000);
  return themeForDay(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}
