import type {
  BarangaySettings,
  ConsolidatedMonthRow,
  ConsolidatedSummary,
  DuplicateMatch,
  EducationalLevel,
  FTJSRecord,
  FullMonthName,
  MonthCode,
  OsyStatus,
  SexCode,
} from '../types';

export const MONTHS: ReadonlyArray<{ index: number; code: MonthCode; full: FullMonthName }> = [
  { index: 0, code: 'JAN', full: 'JANUARY' },
  { index: 1, code: 'FEB', full: 'FEBRUARY' },
  { index: 2, code: 'MAR', full: 'MARCH' },
  { index: 3, code: 'APR', full: 'APRIL' },
  { index: 4, code: 'MAY', full: 'MAY' },
  { index: 5, code: 'JUN', full: 'JUNE' },
  { index: 6, code: 'JUL', full: 'JULY' },
  { index: 7, code: 'AUG', full: 'AUGUST' },
  { index: 8, code: 'SEP', full: 'SEPTEMBER' },
  { index: 9, code: 'OCT', full: 'OCTOBER' },
  { index: 10, code: 'NOV', full: 'NOVEMBER' },
  { index: 11, code: 'DEC', full: 'DECEMBER' },
];

export const DEFAULT_SETTINGS: BarangaySettings = {
  id: 'default',
  barangayName: 'Barangay Batong Malake',
  municipalityProvince: 'Los Baños, Laguna',
  reportHeaderLine1: 'ROSTER OF BENEFICIARIES/AVAILEES',
  reportHeaderLine2: '(RA 11261 -FIRST TIME JOBSEEKERS ACT)',
  noteText:
    'This form shall be accomplished by the barangay of concerned agency to be submitted to DILG through City/Municipality of DICT).',
  preparedByName: 'Andrea B. Castillo',
  preparedByTitle: 'Barangay Clerk',
  notedByName: 'Hon. Ian N. Kalaw',
  notedByTitle: 'Barangay Chairman',
  sealDataUrl: '/assets/official-seal.png',
  // Never bundle a real signature: everything in /public is downloadable by anyone.
  signatureDataUrl: '',
  showSignature: true,
};

/** Address of the signature that older versions shipped with the app. The file no longer exists. */
const REMOVED_SIGNATURE_PATH = '/assets/chairman-signature.png';

/** Fill in defaults and drop the address of the removed bundled signature from older saves and backups. */
export function withSettingsDefaults(saved: Partial<BarangaySettings>): BarangaySettings {
  const merged = { ...DEFAULT_SETTINGS, ...saved };
  return merged.signatureDataUrl === REMOVED_SIGNATURE_PATH
    ? { ...merged, signatureDataUrl: '' }
    : merged;
}

/**
 * Uppercase text while strictly preserving Filipino/Spanish Ñ/ñ (ñ -> Ñ).
 */
export function toUpperPreserveEnie(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFC')
    .replace(/ñ/g, 'Ñ')
    .toLocaleUpperCase('es-ES')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalize a month string or abbreviation to full uppercase English month name.
 */
export function normalizeDobMonth(input: string | null | undefined): string {
  if (!input) return '';
  const cleaned = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';

  const num = Number(cleaned);
  if (Number.isInteger(num) && num >= 1 && num <= 12) {
    return MONTHS[num - 1].full;
  }

  for (const m of MONTHS) {
    if (m.full === cleaned || m.code === cleaned || m.full.startsWith(cleaned.slice(0, 3))) {
      return m.full;
    }
  }
  if (cleaned === 'SEPT') return 'SEPTEMBER';
  return cleaned;
}

export function getMonthIndexByName(monthName: string): number {
  const norm = normalizeDobMonth(monthName);
  const found = MONTHS.find((m) => m.full === norm);
  return found ? found.index : -1;
}

/**
 * Auto-calculates applicant age relative to the reporting year and reporting month.
 */
export function calculateAgeForReportingMonth(
  dobMonth: string,
  dobDate: number | null,
  dobYear: number | null,
  reportingMonthIndex: number,
  reportingYear: number
): number | null {
  if (!dobYear || dobYear < 1900 || dobYear > reportingYear) return null;
  const birthMonthIdx = getMonthIndexByName(dobMonth);
  if (birthMonthIdx === -1) {
    return reportingYear - dobYear;
  }

  let age = reportingYear - dobYear;
  if (birthMonthIdx > reportingMonthIndex) {
    age -= 1;
  }
  // If birth month equals reporting month and day is valid (1..31), standard end-of-month age holds
  if (dobDate !== null && (dobDate < 1 || dobDate > 31)) {
    return Math.max(0, age);
  }
  return Math.max(0, age);
}

export function normalizeSex(input: string | null | undefined): SexCode {
  const s = (input ?? '').trim().toUpperCase();
  if (/^(F|FEMALE|BABAE)\b/.test(s)) return 'F';
  if (/^(M|MALE|LALAKI)\b/.test(s)) return 'M';
  return '';
}

export function normalizeEducationalLevel(input: string | null | undefined): EducationalLevel {
  const s = (input ?? '').trim().toUpperCase();
  if (/ELEM|HIGH|SHS|JHS|SECONDARY|^HS$/.test(s)) return 'ELEM_HS';
  if (/COLLEGE|BACHELOR|UNIVERS|VOC|TECH|TERTIARY/.test(s)) return 'COLLEGE';
  return '';
}

/** True when a field counted in the official reports still has to be filled in. */
export function isMissingReportField(r: FTJSRecord): boolean {
  return r.sex === '' || r.educationalLevel === '';
}

export function needsReview(r: FTJSRecord): boolean {
  return (
    isMissingReportField(r) ||
    r.lowConfidenceFields.length > 0 ||
    (r.overallConfidence !== null && r.overallConfidence < 90)
  );
}

export function normalizeOsy(input: string | null | undefined): OsyStatus {
  const s = (input ?? '').trim().toUpperCase();
  if (s === 'YES' || s === 'Y' || s === 'TRUE' || s === '1') return 'YES';
  return 'NO';
}

/**
 * Strip diacritics ONLY for fuzzy comparison keys (never mutates stored record display).
 */
function stripForComparison(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Levenshtein edit distance for fuzzy duplicate detection.
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  );
  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[a.length][b.length];
}

/**
 * Detect exact and fuzzy duplicates across records (typically within the active year or month).
 * Exact: Same normalized Last + First + DOB (or Last + First + Middle when DOB missing).
 * Fuzzy: Same DOB with similar name (edit distance <= 2) OR identical Last+First with close DOB/middle name.
 */
export function detectDuplicates(records: FTJSRecord[]): Map<string, DuplicateMatch> {
  const matches = new Map<string, DuplicateMatch>();

  for (let i = 0; i < records.length; i++) {
    const a = records[i];
    const aLast = stripForComparison(a.lastName);
    const aFirst = stripForComparison(a.firstName);
    if (!aLast && !aFirst) continue;
    const aDob = `${normalizeDobMonth(a.dobMonth)}-${a.dobDate ?? ''}-${a.dobYear ?? ''}`;
    const hasADob = Boolean(a.dobMonth && a.dobDate && a.dobYear);

    for (let j = i + 1; j < records.length; j++) {
      const b = records[j];
      const bLast = stripForComparison(b.lastName);
      const bFirst = stripForComparison(b.firstName);
      if (!bLast && !bFirst) continue;
      const bDob = `${normalizeDobMonth(b.dobMonth)}-${b.dobDate ?? ''}-${b.dobYear ?? ''}`;
      const hasBDob = Boolean(b.dobMonth && b.dobDate && b.dobYear);

      const sameLast = aLast === bLast;
      const sameFirst = aFirst === bFirst;
      const sameDob = hasADob && hasBDob && aDob === bDob;

      let matchType: 'EXACT' | 'FUZZY' | null = null;
      let reason = '';

      if (sameLast && sameFirst && sameDob) {
        matchType = 'EXACT';
        reason = `Exact name and DOB match with ${b.lastName}, ${b.firstName} (${MONTHS[b.monthIndex]?.code ?? ''} ${b.year})`;
      } else if (sameLast && sameFirst && (!hasADob || !hasBDob)) {
        matchType = 'EXACT';
        reason = `Exact full name match with ${b.lastName}, ${b.firstName}`;
      } else if (sameDob && levenshteinDistance(`${aLast}${aFirst}`, `${bLast}${bFirst}`) <= 2) {
        matchType = 'FUZZY';
        reason = `Fuzzy name match with same DOB (${b.lastName}, ${b.firstName})`;
      } else if (
        sameLast &&
        levenshteinDistance(aFirst, bFirst) <= 2 &&
        a.dobYear &&
        b.dobYear &&
        a.dobYear === b.dobYear
      ) {
        matchType = 'FUZZY';
        reason = `Similar first name & birth year as ${b.lastName}, ${b.firstName}`;
      }

      if (matchType) {
        if (!matches.has(a.id) || matchType === 'EXACT') {
          matches.set(a.id, { recordId: a.id, duplicateOfId: b.id, matchType, reason });
        }
        if (!matches.has(b.id) || matchType === 'EXACT') {
          matches.set(b.id, {
            recordId: b.id,
            duplicateOfId: a.id,
            matchType,
            reason: reason.replace(`${b.lastName}, ${b.firstName}`, `${a.lastName}, ${a.firstName}`),
          });
        }
      }
    }
  }

  return matches;
}

/**
 * Computes the 100% auto-calculated Consolidated Annual Summary (JAN-DEC + TOTAL)
 * directly from saved FTJS records for a given year. Zero manual counting.
 */
export function computeConsolidatedSummary(records: FTJSRecord[], year: number): ConsolidatedSummary {
  const yearRecords = records.filter((r) => r.year === year);

  const months: ConsolidatedMonthRow[] = MONTHS.map((m) => {
    const monthRecs = yearRecords.filter((r) => r.monthIndex === m.index);
    const hasRecords = monthRecs.length > 0;
    let male = 0;
    let female = 0;
    let elemHs = 0;
    let college = 0;
    let osy = 0;

    for (const r of monthRecs) {
      if (r.sex === 'F') female += 1;
      else if (r.sex === 'M') male += 1;

      if (r.educationalLevel === 'ELEM_HS') elemHs += 1;
      else if (r.educationalLevel === 'COLLEGE') college += 1;

      if (r.osy === 'YES') osy += 1;
    }

    return {
      monthIndex: m.index,
      monthCode: m.code,
      fullMonthName: m.full,
      hasRecords,
      total: monthRecs.length,
      male,
      female,
      elemHs,
      college,
      osy,
    };
  });

  const grandTotal = months.reduce(
    (acc, row) => ({
      total: acc.total + row.total,
      male: acc.male + row.male,
      female: acc.female + row.female,
      elemHs: acc.elemHs + row.elemHs,
      college: acc.college + row.college,
      osy: acc.osy + row.osy,
    }),
    { total: 0, male: 0, female: 0, elemHs: 0, college: 0, osy: 0 }
  );

  return { year, months, grandTotal };
}

/**
 * Generates clean CSV export for internal or spreadsheet review (UTF-8 BOM preserves Ñ in Excel).
 */
export function generateRecordsCsv(records: FTJSRecord[], includeInternalFields = true): string {
  const escapeCsv = (val: string | number | boolean | null | undefined): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Last Name',
    'First Name',
    'Middle Name',
    'Age',
    'DOB Month',
    'DOB Date',
    'DOB Year',
    'M',
    'F',
    'Elementary/High School',
    'College',
    'Course',
    'Out of School Youth',
    ...(includeInternalFields ? ['Address (Internal)', 'Contact Info (Internal)', 'Verified'] : []),
  ];

  const rows = records.map((r) => [
    r.lastName,
    r.firstName,
    r.middleName,
    r.age ?? '',
    r.dobMonth,
    r.dobDate ?? '',
    r.dobYear ?? '',
    r.sex === 'M' ? '/' : '',
    r.sex === 'F' ? '/' : '',
    r.educationalLevel === 'ELEM_HS' ? '/' : '',
    r.educationalLevel === 'COLLEGE' ? '/' : '',
    r.course,
    r.osy,
    ...(includeInternalFields ? [r.address, r.contactInfo, r.verified ? 'YES' : 'NO'] : []),
  ]);

  return '\uFEFF' + [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
}

export function createEmptyRecord(year: number, monthIndex: number): FTJSRecord {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    year,
    monthIndex,
    lastName: '',
    firstName: '',
    middleName: '',
    dobMonth: '',
    dobDate: null,
    dobYear: null,
    age: null,
    ageManualOverride: false,
    sex: '',
    educationalLevel: '',
    course: '',
    osy: 'NO',
    address: '',
    contactInfo: '',
    verified: false,
    overallConfidence: null,
    lowConfidenceFields: [],
    ocrNotes: '',
    photoId: null,
    createdAt: now,
    updatedAt: now,
  };
}
