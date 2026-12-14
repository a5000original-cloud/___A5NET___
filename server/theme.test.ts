import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOLIDAY_LEAD_DAYS, seasonForMonth, themeForDate, themeForDay } from './theme';

test('сезоны идут по месяцам северного полушария', () => {
  assert.equal(seasonForMonth(12), 'winter');
  assert.equal(seasonForMonth(1), 'winter');
  assert.equal(seasonForMonth(3), 'spring');
  assert.equal(seasonForMonth(6), 'summer');
  assert.equal(seasonForMonth(9), 'autumn');
  assert.equal(seasonForMonth(11), 'autumn');
});

test('праздник включается за 5 дней и держится в сам день', () => {
  const early = themeForDay(2026, 12, 26);
  assert.equal(early.kind, 'season');
  assert.equal(early.key, 'winter');

  const start = themeForDay(2026, 12, 27);
  assert.equal(start.kind, 'holiday');
  assert.equal(start.key, 'new_year');
  assert.equal(start.daysLeft, HOLIDAY_LEAD_DAYS);
  assert.equal(start.season, 'winter');

  const day = themeForDay(2027, 1, 1);
  assert.equal(day.key, 'new_year');
  assert.equal(day.daysLeft, 0);
});

test('ближайший праздник выигрывает, а после него возвращается сезон', () => {
  // 3 января — уже не новый год, но ещё перед Рождеством.
  const christmas = themeForDay(2027, 1, 3);
  assert.equal(christmas.key, 'christmas');
  assert.equal(christmas.daysLeft, 4);

  // 2 января: Рождество через 5 дней, Новый год уже прошёл.
  assert.equal(themeForDay(2027, 1, 2).key, 'christmas');
  // 31 января: до 23 февраля больше пяти дней.
  assert.equal(themeForDay(2027, 1, 31).kind, 'season');
  assert.equal(themeForDay(2027, 2, 18).key, 'defender');
  assert.equal(themeForDay(2027, 2, 17).kind, 'season');
  // После праздника окно закрывается.
  assert.equal(themeForDay(2027, 2, 24).kind, 'season');
});

test('осенние и весенние праздники попадают в окно', () => {
  assert.equal(themeForDay(2026, 10, 25).kind, 'season');
  assert.equal(themeForDay(2026, 10, 26).key, 'halloween');
  assert.equal(themeForDay(2026, 10, 27).key, 'halloween');
  assert.equal(themeForDay(2027, 10, 31).daysLeft, 0);
  assert.equal(themeForDay(2027, 4, 27).key, 'labour');
  assert.equal(themeForDay(2027, 6, 7).key, 'russia');
});

test('московская дата считается со сдвигом UTC+3', () => {
  // 31 декабря 22:30 UTC — это уже 1 января в Москве.
  const theme = themeForDate(new Date('2026-12-31T22:30:00Z'));
  assert.equal(theme.key, 'new_year');
  assert.equal(theme.daysLeft, 0);
  const utc = themeForDate(new Date('2026-12-31T22:30:00Z'), 0);
  assert.equal(utc.key, 'new_year');
  assert.equal(utc.daysLeft, 1);
});
