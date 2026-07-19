import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone } from '../src/utils/phone.js';

test('German national format with leading 0', () => {
  assert.equal(normalizePhone('0170 1234567'), '+491701234567');
  assert.equal(normalizePhone('01701234567'), '+491701234567');
  assert.equal(normalizePhone('0170-123-4567'), '+491701234567');
  assert.equal(normalizePhone('0170.123.45.67'), '+491701234567');
});

test('international format with +', () => {
  assert.equal(normalizePhone('+491701234567'), '+491701234567');
  assert.equal(normalizePhone('+49 170 1234567'), '+491701234567');
  assert.equal(normalizePhone('+49 (170) 1234567'), '+491701234567');
});

test('trunk zero in parentheses after country code is dropped', () => {
  assert.equal(normalizePhone('+49 (0) 170 1234567'), '+491701234567');
  assert.equal(normalizePhone('0049 (0) 170 1234567'), '+491701234567');
});

test('00 international dialing prefix', () => {
  assert.equal(normalizePhone('0049 170 1234567'), '+491701234567');
  assert.equal(normalizePhone('00380 67 123 45 67'), '+380671234567');
});

test('country code typed without +', () => {
  assert.equal(normalizePhone('49 170 1234567'), '+491701234567');
  assert.equal(normalizePhone('491701234567'), '+491701234567');
});

test('German mobile typed without the leading 0', () => {
  assert.equal(normalizePhone('170 1234567'), '+491701234567');
  assert.equal(normalizePhone('1701234567'), '+491701234567');
});

test('non-German international numbers pass through', () => {
  assert.equal(normalizePhone('+380 67 123 45 67'), '+380671234567');
  assert.equal(normalizePhone('+43 664 1234567'), '+436641234567');
});

test('all typed variants of the same number collapse to one value', () => {
  const variants = ['+49 170 1234567', '0170 1234567', '0049 170 1234567', '49 170 1234567', '+49 (0)170 1234567'];
  const normalized = new Set(variants.map(normalizePhone));
  assert.deepEqual([...normalized], ['+491701234567']);
});

test('normalization is idempotent', () => {
  const once = normalizePhone('0170 1234567');
  assert.equal(normalizePhone(once), once);
});

test('garbage and ambiguous input returns null', () => {
  assert.equal(normalizePhone(''), null);
  assert.equal(normalizePhone('   '), null);
  assert.equal(normalizePhone('abc'), null);
  assert.equal(normalizePhone('+'), null);
  assert.equal(normalizePhone(null), null);
  assert.equal(normalizePhone(undefined), null);
  assert.equal(normalizePhone(1701234567), null); // numbers must arrive as strings
  assert.equal(normalizePhone('12345'), null); // too short to be a phone
});
