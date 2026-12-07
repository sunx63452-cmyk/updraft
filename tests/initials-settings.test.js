import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeInitials, isBlocked } from '../src/initials.js';
import { normalizeSettings, loadSettings, saveSettings } from '../src/settings.js';
import { memoryStorage } from '../src/leaderboard.js';
import { DEFAULT_SETTINGS } from '../src/config.js';

test('initials are uppercased, alphanumeric and at most three characters', () => {
  assert.equal(sanitizeInitials('ab'), 'AB');
  assert.equal(sanitizeInitials(' j.b-7x '), 'JB7');
  assert.equal(sanitizeInitials('<b>'), 'B');
  assert.equal(sanitizeInitials(null), '');
});

test('offensive initials are blocked, including digit look-alikes', () => {
  assert.ok(isBlocked('ass'));
  assert.ok(isBlocked('A55'));
  assert.ok(!isBlocked('ACE'));
  assert.ok(!isBlocked('C9'));
});

test('settings fall back to defaults when stored values are missing or invalid', () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  const s = normalizeSettings({ roundSeconds: 33, difficulty: 'insane', dayRolloverHour: 99, operatorPin: '12ab34', eventName: 'x'.repeat(80) });
  assert.equal(s.roundSeconds, 60);
  assert.equal(s.difficulty, 'standard');
  assert.equal(s.dayRolloverHour, 12);
  assert.equal(s.operatorPin, '1234');
  assert.equal(s.eventName.length, 40);
});

test('settings survive a reload and corrupted storage', () => {
  const storage = memoryStorage();
  saveSettings({ ...DEFAULT_SETTINGS, roundSeconds: 45, difficulty: 'pro' }, storage);
  assert.equal(loadSettings(storage).roundSeconds, 45);
  storage.setItem('updraft.v1.settings', '{oops');
  assert.deepEqual(loadSettings(storage), DEFAULT_SETTINGS);
});
