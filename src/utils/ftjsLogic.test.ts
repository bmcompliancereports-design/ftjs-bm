import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  calculateAgeForReportingMonth,
  computeConsolidatedSummary,
  detectDuplicates,
  generateRecordsCsv,
  isMissingReportField,
  needsReview,
  normalizeDobMonth,
  normalizeEducationalLevel,
  normalizeSex,
  toUpperPreserveEnie,
  withSettingsDefaults,
} from './ftjsLogic';
import { buildDec2026SampleRecords } from './sampleData';

test('toUpperPreserveEnie strictly preserves Ñ/ñ while uppercasing names', () => {
  assert.equal(toUpperPreserveEnie('vereña'), 'VEREÑA');
  assert.equal(toUpperPreserveEnie('Fandiño'), 'FANDIÑO');
  assert.equal(toUpperPreserveEnie('Jckhie Christiañel'), 'JCKHIE CHRISTIAÑEL');
  assert.equal(toUpperPreserveEnie('  Los Baños,  Laguna  '), 'LOS BAÑOS, LAGUNA');
});

test('normalizeDobMonth handles abbreviations, numbers, and full names', () => {
  assert.equal(normalizeDobMonth('dec'), 'DECEMBER');
  assert.equal(normalizeDobMonth('Sept'), 'SEPTEMBER');
  assert.equal(normalizeDobMonth('5'), 'MAY');
  assert.equal(normalizeDobMonth('february'), 'FEBRUARY');
});

test('calculateAgeForReportingMonth computes exact age against reporting month and year', () => {
  assert.equal(calculateAgeForReportingMonth('MAY', 21, 2005, 11, 2026), 21);
  assert.equal(calculateAgeForReportingMonth('DECEMBER', 9, 2002, 11, 2026), 24);
  assert.equal(calculateAgeForReportingMonth('DECEMBER', 9, 2002, 10, 2026), 23);
  assert.equal(calculateAgeForReportingMonth('FEBRUARY', 23, 2002, 0, 2026), 23);
});

test('Dec 2026 sample dataset matches exact 13 records: 10 M, 3 F, 13 College, 0 Elem/HS, 0 OSY', () => {
  const sample = buildDec2026SampleRecords();
  assert.equal(sample.length, 13);

  const summary = computeConsolidatedSummary(sample, 2026);
  const dec = summary.months[11];
  assert.equal(dec.monthCode, 'DEC');
  assert.equal(dec.hasRecords, true);
  assert.equal(dec.total, 13);
  assert.equal(dec.male, 10);
  assert.equal(dec.female, 3);
  assert.equal(dec.elemHs, 0);
  assert.equal(dec.college, 13);
  assert.equal(dec.osy, 0);

  // Empty months remain hasRecords = false
  assert.equal(summary.months[0].hasRecords, false);
  assert.equal(summary.grandTotal.total, 13);
  assert.equal(summary.grandTotal.male, 10);
  assert.equal(summary.grandTotal.female, 3);
  assert.equal(summary.grandTotal.college, 13);
});

test('detectDuplicates flags both exact and fuzzy matches while preserving distinct siblings', () => {
  const sample = buildDec2026SampleRecords();
  // Siblings JOHN MICHAEL VEREÑA and JOHN CARLO VEREÑA have different DOBs & distinct first names -> NOT duplicates
  const initialMatches = detectDuplicates(sample);
  assert.equal(initialMatches.size, 0);

  // Add exact duplicate of first record
  const exactDup = { ...sample[0], id: 'dup-exact-1' };
  // Add fuzzy duplicate of LAPIZ BLACE (typo BLAKE, same DOB)
  const fuzzyDup = { ...sample[12], id: 'dup-fuzzy-1', firstName: 'BLAKE' };
  const matches = detectDuplicates([...sample, exactDup, fuzzyDup]);

  assert.equal(matches.get('dup-exact-1')?.matchType, 'EXACT');
  assert.equal(matches.get('dup-fuzzy-1')?.matchType, 'FUZZY');
});

test('generateRecordsCsv excludes internal address/contactInfo when official-only mode is used', () => {
  const sample = buildDec2026SampleRecords().slice(0, 1);
  const officialCsv = generateRecordsCsv(sample, false);
  assert.ok(officialCsv.includes('VEREÑA'));
  assert.ok(!officialCsv.includes('Purok 2'));
  assert.ok(!officialCsv.includes('0917-512-0011'));
});

test('unknown sex and educational level stay blank, are not counted, and need review', () => {
  for (const s of ['', 'N/A', '?', 'UNKNOWN', 'MARIA']) assert.equal(normalizeSex(s), '', s);
  for (const s of ['M', 'male', 'Lalaki']) assert.equal(normalizeSex(s), 'M', s);
  for (const s of ['F', 'Female', 'babae']) assert.equal(normalizeSex(s), 'F', s);
  for (const s of ['', 'N/A']) assert.equal(normalizeEducationalLevel(s), '', s);
  for (const s of ['COLLEGE', 'Bachelor', 'Tech-Voc']) assert.equal(normalizeEducationalLevel(s), 'COLLEGE', s);
  for (const s of ['ELEM_HS', 'Senior High School', 'HS']) assert.equal(normalizeEducationalLevel(s), 'ELEM_HS', s);

  const known = buildDec2026SampleRecords()[0];
  const unknown = { ...known, id: 'x', sex: '' as const, educationalLevel: '' as const };
  assert.equal(isMissingReportField(unknown), true);
  assert.equal(needsReview({ ...unknown, overallConfidence: 100, lowConfidenceFields: [] }), true);
  const { grandTotal } = computeConsolidatedSummary([known, unknown], 2026);
  assert.equal(grandTotal.total, 2);
  assert.equal(grandTotal.male + grandTotal.female, 1);
  assert.equal(grandTotal.elemHs + grandTotal.college, 1);
});

test('the app ships without a signature and drops the old bundled address', () => {
  assert.equal(DEFAULT_SETTINGS.signatureDataUrl, '');
  assert.equal(
    withSettingsDefaults({ signatureDataUrl: '/assets/chairman-signature.png' }).signatureDataUrl,
    ''
  );
  const own = 'data:image/png;base64,AAAA';
  assert.equal(withSettingsDefaults({ signatureDataUrl: own }).signatureDataUrl, own);
});
