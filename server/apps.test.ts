import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MINI_APPS, getMiniApp, isSafeExternalUrl, listMiniApps } from './apps';

test('каталог мини-приложений без повторов и с рабочими адресами', () => {
  assert.ok(MINI_APPS.length >= 4);
  assert.equal(new Set(MINI_APPS.map((app) => app.slug)).size, MINI_APPS.length);
  for (const app of MINI_APPS) {
    assert.ok(app.title.length > 0);
    assert.ok(app.glyph.length > 0);
    if (app.kind === 'internal') {
      assert.equal(app.url, undefined);
    } else {
      assert.equal(typeof app.url, 'string');
      assert.equal(isSafeExternalUrl(app.url as string), true);
    }
  }
});

test('мини-приложение ищется по слагу, копии не разделяют состояние', () => {
  const notes = getMiniApp('notes');
  assert.ok(notes);
  const copy = listMiniApps()[0];
  copy.title = 'Изменено';
  assert.equal(listMiniApps()[0].title, 'Заметки');
  assert.equal(getMiniApp('nope'), null);
});

test('опасные схемы адресов не считаются внешним приложением', () => {
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('http://example.com'), false);
  assert.equal(isSafeExternalUrl('не url'), false);
  assert.equal(isSafeExternalUrl('https://example.com'), true);
});
