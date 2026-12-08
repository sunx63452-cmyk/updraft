import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES, STRINGS, getLanguage, setLanguage, t } from '../src/i18n.js';
import { normalizeSettings } from '../src/settings.js';

const placeholders = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

test('translation catalogs have identical keys and matching placeholders', () => {
  const keys = Object.keys(STRINGS.en).sort();
  for (const language of Object.keys(LANGUAGES)) {
    assert.deepEqual(Object.keys(STRINGS[language]).sort(), keys, `${language} keys`);
    for (const key of keys) {
      assert.deepEqual(placeholders(STRINGS[language][key]), placeholders(STRINGS.en[key]), `${language}.${key} placeholders`);
    }
  }
});

test('every translation is a non-empty string', () => {
  for (const [language, strings] of Object.entries(STRINGS)) {
    for (const [key, value] of Object.entries(strings)) {
      assert.equal(typeof value, 'string', `${language}.${key} type`);
      assert.ok(value.trim(), `${language}.${key} is empty`);
    }
  }
});

test('translation lookup falls back to English, then to the key', () => {
  assert.equal(t('start.cta', {}, 'unknown'), STRINGS.en['start.cta']);
  assert.equal(t('not.a.translation', {}, 'fr'), 'not.a.translation');
  assert.equal(t('toString', {}, 'toString'), 'toString');
});

test('language selection falls back to English for unknown codes', () => {
  assert.equal(setLanguage('fr'), 'fr');
  assert.equal(getLanguage(), 'fr');
  assert.equal(setLanguage('xx'), 'en');
  assert.equal(getLanguage(), 'en');
});

test('settings keep supported languages and normalize unknown codes to English', () => {
  assert.equal(normalizeSettings({ language: 'xx' }).language, 'en');
  assert.equal(normalizeSettings({ language: 'fr' }).language, 'fr');
});