// Каталог мини-приложений. Внутренние приложения живут в самом A5NET,
// внешние открываются как сайт внутри оболочки. Список фиксированный:
// произвольный URL от пользователя сюда не попадает.
export type MiniAppKind = 'internal' | 'external';

export interface MiniApp {
  slug: string;
  title: string;
  subtitle: string;
  kind: MiniAppKind;
  glyph: string;
  accent: number;
  url?: string;
}

export const MINI_APPS: MiniApp[] = [
  {
    slug: 'notes',
    title: 'Заметки',
    subtitle: 'Личные записи на этом устройстве',
    kind: 'internal',
    glyph: 'З',
    accent: 152,
  },
  {
    slug: 'focus',
    title: 'Фокус',
    subtitle: 'Таймер 25 и 5 минут',
    kind: 'internal',
    glyph: 'Ф',
    accent: 196,
  },
  {
    slug: 'wiki',
    title: 'Википедия',
    subtitle: 'Свободная энциклопедия',
    kind: 'external',
    glyph: 'В',
    accent: 210,
    url: 'https://ru.m.wikipedia.org/wiki/Заглавная_страница',
  },
  {
    slug: 'map',
    title: 'Карта',
    subtitle: 'OpenStreetMap рядом',
    kind: 'external',
    glyph: 'К',
    accent: 120,
    url: 'https://www.openstreetmap.org/export/embed.html?bbox=37.35%2C55.57%2C37.85%2C55.92&layer=mapnik',
  },
];

export function listMiniApps(): MiniApp[] {
  return MINI_APPS.map((app) => ({ ...app }));
}

export function getMiniApp(slug: string): MiniApp | null {
  const app = MINI_APPS.find((item) => item.slug === slug);
  return app ? { ...app } : null;
}

// Внешние адреса только https и только из каталога: это не прокси и не редирект.
export function isSafeExternalUrl(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}
