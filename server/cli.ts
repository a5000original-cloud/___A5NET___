import { openDb } from './db';
import { setRoleByHandle, normalizeHandle } from './feed';

// Использование: npm run make-owner -- <ник>
const raw = process.argv[2];
const handle = raw ? normalizeHandle(raw) : null;
if (!handle) {
  console.error('Укажите ник: npm run make-owner -- <ник>');
  process.exit(1);
}

const db = openDb(process.env.DB_PATH ?? 'a5net.db');
const ok = setRoleByHandle(db, handle, 'owner');
db.close();
if (!ok) {
  console.error(`Профиль с ником «${handle}» не найден. Сначала войдите по инвайту.`);
  process.exit(1);
}
console.log(`«${handle}» теперь владелец.`);
