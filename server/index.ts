import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db';
import { createApp } from './app';

const secret = process.env.SESSION_SECRET;
if (!secret || secret.length < 16) {
  throw new Error('Задайте SESSION_SECRET (не короче 16 символов).');
}

const db = openDb(process.env.DB_PATH ?? 'a5net.db');
const app = createApp(db, secret, {
  bootstrapInvite: process.env.BOOTSTRAP_INVITE,
  ownerHandle: process.env.OWNER_HANDLE,
});

// Собранный фронтенд (dist) отдаём с того же сервера.
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist');
app.use(express.static(dist));
app.get(/^\/(?!api\/).*/, (_req, res) => {
  res.sendFile(path.join(dist, 'index.html'));
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`A5NET слушает порт ${port}`);
});
