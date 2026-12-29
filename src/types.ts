export type MonthCode =
  | 'JAN'
  | 'FEB'
  | 'MAR'
  | 'APR'
  | 'MAY'
  | 'JUN'
  | 'JUL'
  | 'AUG'
  | 'SEP'
  | 'OCT'
  | 'NOV'
  | 'DEC';

export type FullMonthName =
  | 'JANUARY'
  | 'FEBRUARY'
  | 'MARCH'
  | 'APRIL'
  | 'MAY'
  | 'JUNE'
  | 'JULY'
  | 'AUGUST'
  | 'SEPTEMBER'
  | 'OCTOBER'
  | 'NOVEMBER'
  | 'DECEMBER';

// '' means not yet known: it must be filled in by a person, never guessed or counted.
export type SexCode = 'M' | 'F' | '';
export type EducationalLevel = 'ELEM_HS' | 'COLLEGE' | '';
export type OsyStatus = 'YES' | 'NO';

export interface FTJSRecord {
  id: string;
  year: number;
  monthIndex: number; // 0 = JAN .. 11 = DEC
  lastName: string;
  firstName: string;
  middleName: string;
  dobMonth: string; // Full uppercase e.g. DECEMBER
  dobDate: number | null;
  dobYear: number | null;
  age: number | null;
  ageManualOverride: boolean;
  sex: SexCode;
  educationalLevel: EducationalLevel;
  course: string;
  osy: OsyStatus;
  // Internal barangay reference only — NEVER exported in official DILG/DICT Monthly/Consolidated reports
  address: string;
  contactInfo: string;
  // OCR & verification metadata
  verified: boolean;
  overallConfidence: number | null; // 0-100
  lowConfidenceFields: string[];
  ocrNotes: string;
  photoId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredPhoto {
  id: string;
  fileName: string;
  mimeType: string;
  dataUrl: string; // Compressed <=1600px JPEG data URL
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
}

export interface BarangaySettings {
  id: 'default';
  barangayName: string;
  municipalityProvince: string;
  reportHeaderLine1: string;
  reportHeaderLine2: string;
  noteText: string;
  preparedByName: string;
  preparedByTitle: string;
  notedByName: string;
  notedByTitle: string;
  sealDataUrl: string; // Default '/assets/official-seal.png' or uploaded custom data URL
  signatureDataUrl: string; // Default '/assets/chairman-signature.png' or uploaded custom data URL
  showSignature: boolean;
}

export interface DuplicateMatch {
  recordId: string;
  duplicateOfId: string;
  matchType: 'EXACT' | 'FUZZY';
  reason: string;
}

export interface ConsolidatedMonthRow {
  monthIndex: number;
  monthCode: MonthCode;
  fullMonthName: FullMonthName;
  hasRecords: boolean;
  total: number;
  male: number;
  female: number;
  elemHs: number;
  college: number;
  osy: number;
}

export interface ConsolidatedSummary {
  year: number;
  months: ConsolidatedMonthRow[];
  grandTotal: {
    total: number;
    male: number;
    female: number;
    elemHs: number;
    college: number;
    osy: number;
  };
}

export interface OcrQueueError {
  status: number;
  message: string;
}

export interface OcrQueueItem {
  id: string;
  fileName: string;
  status: 'queued' | 'compressing' | 'processing' | 'retrying' | 'done' | 'failed';
  attempt: number;
  error?: OcrQueueError;
  recordId?: string;
  confidence?: number;
  previewUrl?: string;
}

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: string;
  barangay: string;
  settings: BarangaySettings;
  records: FTJSRecord[];
  photos: StoredPhoto[];
}

export interface DocumentAnalysisResult {
  summary: string;
  keyPoints: string[];
  answer: string;
  extractedRecords: Array<{
    lastName: string;
    firstName: string;
    middleName: string;
    dobMonth: string;
    dobDate: number;
    dobYear: number;
    sex: string;
    educationalLevel: string;
    course: string;
    osy: string;
    address: string;
    contactInfo: string;
  }>;
}

export type ActiveTab =
  | 'logbook'
  | 'ocr'
  | 'monthly-report'
  | 'consolidated-report'
  | 'drive';
