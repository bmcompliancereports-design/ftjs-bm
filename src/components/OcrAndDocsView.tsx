import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSearch,
  FileText,
  Image as ImageIcon,
  Loader2,
  PlusCircle,
  RefreshCw,
  Send,
  Upload,
} from 'lucide-react';
import type {
  ConsolidatedSummary,
  DocumentAnalysisResult,
  FTJSRecord,
  OcrQueueError,
  OcrQueueItem,
  StoredPhoto,
} from '../types';
import {
  MONTHS,
  calculateAgeForReportingMonth,
  normalizeDobMonth,
  normalizeEducationalLevel,
  normalizeOsy,
  normalizeSex,
  toUpperPreserveEnie,
} from '../utils/ftjsLogic';
import { compressImageForOcr, fileToBase64 } from '../utils/imageProcessor';
import { savePhoto } from '../utils/indexedDb';
import {
  MAX_OCR_ATTEMPTS,
  formatApiErrorDisplay,
  getApiJson,
  postApiJson,
  shouldRetryApiStatus,
} from '../utils/apiClient';

interface OcrAndDocsViewProps {
  year: number;
  monthIndex: number;
  monthRecords: FTJSRecord[];
  consolidatedSummary: ConsolidatedSummary;
  onRecordsExtracted: (records: FTJSRecord[]) => Promise<void>;
  onGoToLogbook: () => void;
}

const SUPPORTED_DOC_ACCEPT =
  '.pdf,.docx,.xlsx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation';

function inferDocMime(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx'))
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xlsx'))
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.pptx'))
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  return '';
}

export const OcrAndDocsView: React.FC<OcrAndDocsViewProps> = ({
  year,
  monthIndex,
  monthRecords,
  consolidatedSummary,
  onRecordsExtracted,
  onGoToLogbook,
}) => {
  const [subMode, setSubMode] = useState<'batch-ocr' | 'doc-analyze' | 'ai-assistant'>('batch-ocr');

  // --- Batch Photo Reading State (parallel processing queue + bounded retry) ---
  const [queue, setQueue] = useState<OcrQueueItem[]>([]);
  const [isRunningQueue, setIsRunningQueue] = useState(false);
  const [isDraggingImages, setIsDraggingImages] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const fileMapRef = useRef<Map<string, File>>(new Map());
  const preparedPhotoMapRef = useRef<Map<string, { photo: StoredPhoto; base64Raw: string }>>(
    new Map()
  );
  const activeJobsRef = useRef(0);
  const serverHealthPromiseRef = useRef<Promise<{ model?: string; keyPresent?: boolean } | null> | null>(
    null
  );

  // --- Document & File Reader State (.pdf, .docx, .xlsx, .pptx) ---
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docTaskMode, setDocTaskMode] = useState<'summarize' | 'extract_records' | 'qa'>(
    'extract_records'
  );
  const [docQuestion, setDocQuestion] = useState('');
  const [docAnalyzing, setDocAnalyzing] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docResult, setDocResult] = useState<DocumentAnalysisResult | null>(null);
  const [docImportedCount, setDocImportedCount] = useState<number | null>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  // --- RA 11261 Guide State ---
  const [assistPrompt, setAssistPrompt] = useState('');
  const [assistLoading, setAssistLoading] = useState(false);
  const [assistError, setAssistError] = useState<string | null>(null);
  const [assistReply, setAssistReply] = useState<string | null>(null);

  const monthName = MONTHS[monthIndex]?.full ?? 'DECEMBER';

  const updateQueueItem = (id: string, patch: Partial<OcrQueueItem>) => {
    setQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const fetchServerHealthOnce = async (): Promise<{ model?: string; keyPresent?: boolean } | null> => {
    if (!serverHealthPromiseRef.current) {
      serverHealthPromiseRef.current = getApiJson<{
        ok: boolean;
        model?: string;
        keyPresent?: boolean;
      }>('/api/health').then((res) => (res.ok ? res.data : null));
    }
    return serverHealthPromiseRef.current;
  };

  const processSinglePhoto = async (file: File, queueId: string): Promise<FTJSRecord | null> => {
    let prepared = preparedPhotoMapRef.current.get(queueId);

    if (!prepared) {
      updateQueueItem(queueId, { status: 'compressing', error: undefined });
      try {
        prepared = await compressImageForOcr(file, 1600, 0.84);
        await savePhoto(prepared.photo);
        preparedPhotoMapRef.current.set(queueId, prepared);
      } catch (err) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to prepare image file for reading.';
        console.error('[Form Photo Prep] Failed to prepare image', { fileName: file.name, err });
        updateQueueItem(queueId, {
          status: 'failed',
          attempt: 1,
          error: { status: 0, message },
        });
        return null;
      }
    }

    const { photo, base64Raw } = prepared;
    updateQueueItem(queueId, {
      previewUrl: photo.dataUrl,
      status: 'processing',
      attempt: 1,
      error: undefined,
    });

    const health = await fetchServerHealthOnce();
    const serverModelName = typeof health?.model === 'string' ? health.model : undefined;

    let lastError: OcrQueueError = {
      status: 0,
      message: 'Unable to read this form photo.',
    };

    for (let attempt = 1; attempt <= MAX_OCR_ATTEMPTS; attempt++) {
      if (attempt > 1) {
        updateQueueItem(queueId, {
          status: 'retrying',
          attempt,
          error: lastError,
        });
        await new Promise((r) => setTimeout(r, 900 * (attempt - 1)));
      }

      const apiRes = await postApiJson<{ data?: Record<string, unknown> }>(
        '/api/ocr/extract',
        {
          imageBase64: base64Raw,
          mimeType: photo.mimeType,
          reportingMonth: monthName,
          reportingYear: year,
        },
        45_000,
        { fallbackModelName: serverModelName }
      );

      if (!apiRes.ok) {
        lastError = apiRes.error;
        if (!shouldRetryApiStatus(apiRes.status, attempt)) {
          break;
        }
        continue;
      }

      const d = (apiRes.data?.data ?? {}) as Record<string, unknown>;
      const dobMonth = normalizeDobMonth(typeof d.dobMonth === 'string' ? d.dobMonth : '');
      const dobDate =
        typeof d.dobDate === 'number' && Number.isInteger(d.dobDate) && d.dobDate > 0
          ? d.dobDate
          : null;
      const dobYear =
        typeof d.dobYear === 'number' && Number.isInteger(d.dobYear) && d.dobYear >= 1900
          ? d.dobYear
          : null;
      const age = calculateAgeForReportingMonth(dobMonth, dobDate, dobYear, monthIndex, year);
      const now = new Date().toISOString();

      const record: FTJSRecord = {
        id: crypto.randomUUID(),
        year,
        monthIndex,
        lastName: toUpperPreserveEnie(typeof d.lastName === 'string' ? d.lastName : ''),
        firstName: toUpperPreserveEnie(typeof d.firstName === 'string' ? d.firstName : ''),
        middleName: toUpperPreserveEnie(typeof d.middleName === 'string' ? d.middleName : ''),
        dobMonth,
        dobDate,
        dobYear,
        age,
        ageManualOverride: false,
        sex: normalizeSex(typeof d.sex === 'string' ? d.sex : ''),
        educationalLevel: normalizeEducationalLevel(
          typeof d.educationalLevel === 'string' ? d.educationalLevel : ''
        ),
        course: toUpperPreserveEnie(typeof d.course === 'string' ? d.course : ''),
        osy: normalizeOsy(typeof d.osy === 'string' ? d.osy : ''),
        address: typeof d.address === 'string' ? d.address.trim() : '',
        contactInfo: typeof d.contactInfo === 'string' ? d.contactInfo.trim() : '',
        verified: false,
        overallConfidence:
          typeof d.overallConfidence === 'number'
            ? Math.max(0, Math.min(100, d.overallConfidence))
            : 85,
        lowConfidenceFields: Array.isArray(d.lowConfidenceFields)
          ? d.lowConfidenceFields.filter((x): x is string => typeof x === 'string')
          : [],
        ocrNotes: typeof d.ocrNotes === 'string' ? d.ocrNotes : '',
        photoId: photo.id,
        createdAt: now,
        updatedAt: now,
      };

      await onRecordsExtracted([record]);
      updateQueueItem(queueId, {
        status: 'done',
        attempt,
        error: undefined,
        recordId: record.id,
        confidence: record.overallConfidence ?? undefined,
      });
      return record;
    }

    updateQueueItem(queueId, {
      status: 'failed',
      error: lastError,
    });
    return null;
  };

  const enqueuePhotoFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    const newItems: Array<{ file: File; item: OcrQueueItem }> = files.map((file) => {
      const id = crypto.randomUUID();
      fileMapRef.current.set(id, file);
      return {
        file,
        item: {
          id,
          fileName: file.name,
          status: 'queued',
          attempt: 0,
        },
      };
    });

    setQueue((prev) => [...newItems.map((x) => x.item), ...prev]);
    activeJobsRef.current += 1;
    setIsRunningQueue(true);

    try {
      // Parallel concurrency worker queue
      let cursor = 0;
      const workerCount = Math.min(3, newItems.length);
      const workers = Array.from({ length: workerCount }, async () => {
        while (cursor < newItems.length) {
          const current = newItems[cursor++];
          try {
            await processSinglePhoto(current.file, current.item.id);
          } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to process photo.';
            console.error('[Form Queue] Unexpected worker error', {
              fileName: current.file.name,
              err,
            });
            updateQueueItem(current.item.id, {
              status: 'failed',
              error: { status: 0, message },
            });
          }
        }
      });

      await Promise.all(workers);
    } finally {
      activeJobsRef.current = Math.max(0, activeJobsRef.current - 1);
      if (activeJobsRef.current === 0) {
        setIsRunningQueue(false);
      }
    }
  };

  const handleRetryQueueItem = async (queueId: string) => {
    const file = fileMapRef.current.get(queueId);
    if (!file) {
      updateQueueItem(queueId, {
        status: 'failed',
        error: {
          status: 0,
          message: 'Original photo is no longer available. Please select the file again.',
        },
      });
      return;
    }

    activeJobsRef.current += 1;
    setIsRunningQueue(true);
    try {
      await processSinglePhoto(file, queueId);
    } finally {
      activeJobsRef.current = Math.max(0, activeJobsRef.current - 1);
      if (activeJobsRef.current === 0) {
        setIsRunningQueue(false);
      }
    }
  };

  const handleClearQueue = () => {
    fileMapRef.current.clear();
    preparedPhotoMapRef.current.clear();
    setQueue([]);
  };

  const completedCount = queue.filter((q) => q.status === 'done' || q.status === 'failed').length;
  const doneCount = queue.filter((q) => q.status === 'done').length;
  const progressPct = queue.length > 0 ? Math.round((completedCount / queue.length) * 100) : 0;

  // --- Document Reader Handler ---
  const handleAnalyzeDocument = async () => {
    if (!docFile) return;
    setDocAnalyzing(true);
    setDocError(null);
    setDocResult(null);
    setDocImportedCount(null);

    try {
      const mimeType = inferDocMime(docFile);
      if (!mimeType) {
        throw new Error('Unsupported file format. Choose a .pdf, .docx, .xlsx, or .pptx file.');
      }
      const fileBase64 = await fileToBase64(docFile);
      const apiRes = await postApiJson<{ data: DocumentAnalysisResult }>(
        '/api/documents/analyze',
        {
          fileBase64,
          mimeType,
          fileName: docFile.name,
          taskMode: docTaskMode,
          question: docQuestion,
        }
      );
      if (!apiRes.ok) {
        throw new Error(formatApiErrorDisplay(apiRes.error));
      }
      setDocResult(apiRes.data.data);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Failed to read file.');
    } finally {
      setDocAnalyzing(false);
    }
  };

  const handleImportExtractedDocRecords = async () => {
    if (!docResult || docResult.extractedRecords.length === 0) return;
    const now = new Date().toISOString();
    const mapped: FTJSRecord[] = docResult.extractedRecords.map((d) => {
      const dobMonth = normalizeDobMonth(d.dobMonth);
      const dobDate = Number.isInteger(d.dobDate) && d.dobDate > 0 ? d.dobDate : null;
      const dobYear = Number.isInteger(d.dobYear) && d.dobYear >= 1900 ? d.dobYear : null;
      return {
        id: crypto.randomUUID(),
        year,
        monthIndex,
        lastName: toUpperPreserveEnie(d.lastName),
        firstName: toUpperPreserveEnie(d.firstName),
        middleName: toUpperPreserveEnie(d.middleName),
        dobMonth,
        dobDate,
        dobYear,
        age: calculateAgeForReportingMonth(dobMonth, dobDate, dobYear, monthIndex, year),
        ageManualOverride: false,
        sex: normalizeSex(d.sex),
        educationalLevel: normalizeEducationalLevel(d.educationalLevel),
        course: toUpperPreserveEnie(d.course),
        osy: normalizeOsy(d.osy),
        address: d.address ?? '',
        contactInfo: d.contactInfo ?? '',
        verified: false,
        overallConfidence: 92,
        lowConfidenceFields: [],
        ocrNotes: `Imported from ${docFile?.name ?? 'uploaded document'}.`,
        photoId: null,
        createdAt: now,
        updatedAt: now,
      };
    });

    await onRecordsExtracted(mapped);
    setDocImportedCount(mapped.length);
  };

  // --- RA 11261 Guide Handler ---
  const runAssistantPrompt = async (promptText: string, mode = 'general') => {
    if (!promptText.trim()) return;
    setAssistPrompt(promptText);
    setAssistLoading(true);
    setAssistError(null);
    setAssistReply(null);

    try {
      const contextSummary = JSON.stringify(
        {
          activeMonth: `${monthName} ${year}`,
          monthRecordCount: monthRecords.length,
          consolidatedYearTotal: consolidatedSummary.grandTotal,
          monthBreakdown: consolidatedSummary.months
            .filter((m) => m.hasRecords)
            .map((m) => ({
              month: m.monthCode,
              total: m.total,
              male: m.male,
              female: m.female,
              elemHs: m.elemHs,
              college: m.college,
              osy: m.osy,
            })),
        },
        null,
        2
      );

      const apiRes = await postApiJson<{ reply: string }>('/api/ai/assist', {
        prompt: promptText,
        mode,
        contextSummary,
      });
      if (!apiRes.ok) {
        throw new Error(formatApiErrorDisplay(apiRes.error));
      }
      setAssistReply(apiRes.data.reply);
    } catch (err) {
      setAssistError(
        err instanceof Error ? err.message : 'Unable to complete your request. Please try again.'
      );
    } finally {
      setAssistLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Full-Width 3-Column Segmented Tab Bar (Zero Horizontal Overflow on 390px Mobile) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#F0B8CD] pb-4">
        <div
          role="tablist"
          aria-label="Upload Forms Sections"
          className="grid w-full grid-cols-3 gap-1.5 rounded-xl border border-[#F0B8CD] bg-[#FBDCE8]/75 p-1.5 sm:max-w-[540px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'batch-ocr'}
            onClick={() => setSubMode('batch-ocr')}
            className={`rounded-lg px-2 py-2.5 text-center font-ui text-[12px] sm:text-[13.5px] font-semibold leading-tight transition-all ${
              subMode === 'batch-ocr'
                ? 'bg-[#C23568] text-white shadow-xs'
                : 'text-[#6B1235] hover:bg-white/70'
            }`}
          >
            Upload Photos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'doc-analyze'}
            onClick={() => setSubMode('doc-analyze')}
            className={`rounded-lg px-2 py-2.5 text-center font-ui text-[12px] sm:text-[13.5px] font-semibold leading-tight transition-all ${
              subMode === 'doc-analyze'
                ? 'bg-[#C23568] text-white shadow-xs'
                : 'text-[#6B1235] hover:bg-white/70'
            }`}
          >
            Upload Files
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'ai-assistant'}
            onClick={() => setSubMode('ai-assistant')}
            className={`rounded-lg px-2 py-2.5 text-center font-ui text-[12px] sm:text-[13.5px] font-semibold leading-tight transition-all ${
              subMode === 'ai-assistant'
                ? 'bg-[#C23568] text-white shadow-xs'
                : 'text-[#6B1235] hover:bg-white/70'
            }`}
          >
            RA 11261 Guide
          </button>
        </div>

        <div className="font-subtitle text-[14px] text-[#7A4258]">
          Selected Month:{' '}
          <strong className="font-ui not-italic font-bold text-[#5E1230]">
            {monthName} {year}
          </strong>
        </div>
      </div>

      {/* MODE 1: UPLOAD PHOTOS */}
      {subMode === 'batch-ocr' && (
        <div className="space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingImages(true);
            }}
            onDragLeave={() => setIsDraggingImages(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingImages(false);
              if (e.dataTransfer.files?.length) {
                enqueuePhotoFiles(e.dataTransfer.files);
              }
            }}
            className={`card-rose flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 sm:px-8 sm:py-14 text-center transition-all ${
              isDraggingImages
                ? 'border-[#C23568] bg-[#FBDCE8]/60'
                : 'border-[#E69AB6] bg-[#FFF7FA] hover:border-[#C23568] hover:bg-white'
            }`}
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#F0B8CD] bg-[#FBDCE8] text-[#C23568]">
              <ImageIcon className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-title text-[20px] sm:text-[22px] text-[#5E1230]">
              Upload Applicant Info Data Sheets
            </h2>
            <p className="mt-2 max-w-xl font-subtitle text-[14.5px] leading-relaxed text-[#7A4258]">
              Select 10, 20, or 50+ applicant form photos at once. Names (including Ñ), birthdates,
              ages, and courses are automatically recorded into your selected month.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#C23568] px-5 py-2.5 font-ui text-[13.5px] font-semibold text-white shadow-xs transition-colors hover:bg-[#A32453]"
              >
                <Upload className="h-4 w-4" />
                Select Form Photos
              </button>
              {doneCount > 0 && (
                <button
                  type="button"
                  onClick={onGoToLogbook}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-4 py-2.5 font-ui text-[13.5px] font-semibold text-[#7A173D] transition-colors hover:bg-[#F4BBD1]"
                >
                  Review {doneCount} Recorded Entry(s) in Dashboard
                </button>
              )}
            </div>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.length) {
                  enqueuePhotoFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
          </div>

          {queue.length > 0 && (
            <div className="card-rose overflow-hidden rounded-xl border border-[#F0B8CD] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0B8CD] bg-[#FBDCE8] px-5 py-3.5">
                <div>
                  <h3 className="font-title text-[16px] text-[#6B1235]">Form Processing Queue</h3>
                  <p className="font-subtitle text-[13.5px] text-[#7A4258] tabular-nums">
                    {completedCount} of {queue.length} processed · {doneCount} recorded
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-ui text-[13px] font-bold text-[#6B1235] tabular-nums">
                    {progressPct}%
                  </span>
                  {!isRunningQueue && (
                    <button
                      type="button"
                      onClick={handleClearQueue}
                      className="font-ui text-[12.5px] font-semibold text-[#7A173D] hover:text-[#5E1230] underline"
                    >
                      Clear List
                    </button>
                  )}
                </div>
              </div>

              <div className="p-5 space-y-4">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F9D3E2]">
                  <div
                    className="h-full rounded-full bg-[#C23568] transition-all duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <ul className="divide-y divide-[#F0B8CD]/60 max-h-96 overflow-y-auto">
                  {queue.map((item) => (
                    <li key={item.id} className="py-3 space-y-2 text-[15px]">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {item.previewUrl ? (
                            <img
                              src={item.previewUrl}
                              alt={item.fileName}
                              referrerPolicy="no-referrer"
                              className="h-9 w-9 rounded-md border border-[#F0B8CD] object-cover shrink-0"
                            />
                          ) : (
                            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#F0B8CD] bg-[#FFF7FA] text-[#C23568] shrink-0">
                              <ImageIcon className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-body font-bold text-[#2D1A22]">
                              {item.fileName}
                            </p>
                            {item.status === 'done' && item.confidence !== undefined && (
                              <p className="font-subtitle text-[13px] text-[#7A4258] tabular-nums">
                                Saved to {monthName} {year} · Match Quality {item.confidence}%
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-2 font-ui text-[11.5px] font-bold uppercase tracking-[0.04em]">
                          {item.status === 'queued' && (
                            <span className="text-[#7A4258]">Queued</span>
                          )}
                          {item.status === 'compressing' && (
                            <span className="inline-flex items-center gap-1 text-[#6E2448]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Preparing
                            </span>
                          )}
                          {item.status === 'processing' && (
                            <span className="inline-flex items-center gap-1 text-[#C23568]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading Form
                            </span>
                          )}
                          {item.status === 'retrying' && (
                            <span className="inline-flex items-center gap-1 text-[#B86A22] tabular-nums">
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Retrying (
                              {Math.min(item.attempt, MAX_OCR_ATTEMPTS)}/{MAX_OCR_ATTEMPTS})
                            </span>
                          )}
                          {item.status === 'done' && (
                            <span className="inline-flex items-center gap-1 text-[#2E7D62]">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Recorded
                            </span>
                          )}
                          {item.status === 'failed' && (
                            <>
                              <span className="inline-flex items-center gap-1 text-[#B91C3C]">
                                <AlertCircle className="h-3.5 w-3.5" /> Failed
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleRetryQueueItem(item.id)}
                                aria-label={`Retry ${item.fileName}`}
                                className="btn inline-flex items-center gap-1 rounded-lg border border-[#B91C3C]/35 bg-[#FDECEF] px-2.5 py-1 font-ui text-[11.5px] font-semibold normal-case tracking-normal text-[#B91C3C] hover:bg-[#FAD6DE]"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Retry
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {item.error && (
                        <div
                          role="alert"
                          className="flex items-start gap-2 rounded-lg border border-[#B91C3C]/35 bg-[#FDECEF] px-3 py-2 text-[#B91C3C]"
                        >
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                          <div className="min-w-0 font-body text-[14px] leading-snug">
                            {item.error.status > 0 && (
                              <strong className="mr-1.5 font-ui text-[12px] font-bold uppercase tracking-[0.03em]">
                                HTTP {item.error.status}
                              </strong>
                            )}
                            <span>{item.error.message}</span>
                          </div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 2: UPLOAD FILES (.pdf, .docx, .xlsx, .pptx) */}
      {subMode === 'doc-analyze' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="card-rose overflow-hidden rounded-xl border border-[#F0B8CD] bg-white lg:col-span-5">
            <div className="border-b border-[#F0B8CD] bg-[#FBDCE8] px-5 py-3.5">
              <h2 className="font-title text-[17px] text-[#6B1235]">
                Upload Document or Spreadsheet
              </h2>
              <p className="mt-0.5 font-subtitle text-[13.5px] text-[#7A4258]">
                Import previous DILG PDFs, Word rosters (.docx), Excel sheets (.xlsx), or slides
                (.pptx)
              </p>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl border border-dashed border-[#E69AB6] bg-[#FFF7FA] p-5 text-center">
                <FileText className="mx-auto h-7 w-7 text-[#C23568]" />
                <p className="mt-2 font-body text-[15px] text-[#2D1A22]">
                  {docFile ? docFile.name : 'Choose a .pdf, .docx, .xlsx, or .pptx file'}
                </p>
                {docFile && (
                  <p className="mt-0.5 font-ui text-[12px] text-[#7A4258] tabular-nums">
                    {(docFile.size / 1024).toFixed(1)} KB
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  className="mt-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-4 py-2 font-ui text-[13px] font-semibold text-[#7A173D] transition-colors hover:bg-[#F4BBD1]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {docFile ? 'Change File' : 'Select Document'}
                </button>
                <input
                  ref={docInputRef}
                  type="file"
                  accept={SUPPORTED_DOC_ACCEPT}
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setDocFile(f);
                    setDocResult(null);
                    setDocError(null);
                    setDocImportedCount(null);
                  }}
                />
              </div>

              <div className="space-y-3.5">
                <label className="block">
                  <span className="font-ui text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#6B1235]">
                    Action
                  </span>
                  <select
                    value={docTaskMode}
                    onChange={(e) =>
                      setDocTaskMode(e.target.value as 'summarize' | 'extract_records' | 'qa')
                    }
                    className="mt-1.5 w-full rounded-lg border border-[#F0B8CD] bg-white px-3 py-2 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
                  >
                    <option value="extract_records">
                      Extract Beneficiary Roster Rows &amp; Summary
                    </option>
                    <option value="summarize">Summarize Key Points &amp; Totals</option>
                    <option value="qa">Answer a Question About This File</option>
                  </select>
                </label>

                <label className="block">
                  <span className="font-ui text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#6B1235]">
                    Specific Question (optional)
                  </span>
                  <textarea
                    rows={3}
                    value={docQuestion}
                    onChange={(e) => setDocQuestion(e.target.value)}
                    placeholder="e.g., Does the consolidated count match the monthly roster? List any discrepancies."
                    className="mt-1.5 w-full rounded-lg border border-[#F0B8CD] bg-white px-3 py-2 font-body text-[15px] text-[#2D1A22] placeholder:text-[#7A4258]/70 focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
                  />
                </label>

                <button
                  type="button"
                  disabled={!docFile || docAnalyzing}
                  onClick={handleAnalyzeDocument}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#C23568] px-4 py-2.5 font-ui text-[13.5px] font-semibold text-white transition-colors hover:bg-[#A32453] disabled:opacity-45"
                >
                  {docAnalyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Reading File...
                    </>
                  ) : (
                    <>
                      <FileSearch className="h-4 w-4" />
                      Read File
                    </>
                  )}
                </button>

                {docError && (
                  <div className="rounded-lg border border-[#B91C3C]/30 bg-[#FDECEF] p-3 font-body text-[14.5px] text-[#B91C3C]">
                    {docError}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="card-rose rounded-xl border border-[#F0B8CD] bg-white p-6 lg:col-span-7">
            {!docResult && !docAnalyzing && (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#F0B8CD] bg-[#FBDCE8] text-[#C23568]">
                  <FileText className="h-5 w-5" />
                </div>
                <p className="mt-3 max-w-md font-subtitle text-[15px] leading-relaxed text-[#7A4258]">
                  Upload any previous DILG PDF, Excel sheet, Word roster, or presentation to extract
                  beneficiaries or double-check figures.
                </p>
              </div>
            )}

            {docAnalyzing && (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-2.5">
                <Loader2 className="h-6 w-6 animate-spin text-[#C23568]" />
                <span className="font-subtitle text-[15px] text-[#7A4258]">
                  Reading document and organizing beneficiary entries...
                </span>
              </div>
            )}

            {docResult && (
              <div className="space-y-4">
                <div>
                  <h3 className="font-title text-[17px] text-[#5E1230]">Document Summary</h3>
                  <p className="mt-1 font-body text-[15.5px] leading-relaxed text-[#4A2B38]">
                    {docResult.summary}
                  </p>
                </div>

                {docResult.answer && (
                  <div className="rounded-lg border border-[#F0B8CD] bg-[#FFF7FA] p-4">
                    <h4 className="font-title text-[15px] text-[#6B1235]">Answer</h4>
                    <p className="mt-1 font-body text-[15.5px] leading-relaxed text-[#2D1A22]">
                      {docResult.answer}
                    </p>
                  </div>
                )}

                {docResult.keyPoints.length > 0 && (
                  <div>
                    <h4 className="font-ui text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                      Key Findings
                    </h4>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 font-body text-[15px] leading-relaxed text-[#4A2B38]">
                      {docResult.keyPoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {docResult.extractedRecords.length > 0 && (
                  <div className="border-t border-[#F0B8CD] pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-title text-[16px] text-[#5E1230]">
                        Found Roster Rows ({docResult.extractedRecords.length})
                      </h4>
                      <button
                        type="button"
                        onClick={handleImportExtractedDocRecords}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#C23568] px-3.5 py-2 font-ui text-[13px] font-semibold text-white hover:bg-[#A32453]"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        Add {docResult.extractedRecords.length} Row(s) to {monthName} {year}
                      </button>
                    </div>

                    {docImportedCount !== null && (
                      <div className="flex items-center justify-between rounded-lg border border-[#2E7D62]/30 bg-[#EBF7F2] px-3.5 py-2.5 font-body text-[15px] text-[#2E7D62]">
                        <span>
                          Added {docImportedCount} record(s) into {monthName} {year}.
                        </span>
                        <button
                          type="button"
                          onClick={onGoToLogbook}
                          className="font-ui text-[13px] font-bold underline"
                        >
                          Open Dashboard
                        </button>
                      </div>
                    )}

                    <div className="max-h-56 overflow-auto rounded-lg border border-[#F0B8CD]">
                      <table className="w-full border-collapse text-left">
                        <thead className="bg-[#FBDCE8] font-ui text-[11px] font-bold uppercase tracking-[0.05em] text-[#6B1235]">
                          <tr>
                            <th className="border-b border-[#F0B8CD] px-3 py-2">Name</th>
                            <th className="border-b border-[#F0B8CD] px-3 py-2">DOB</th>
                            <th className="border-b border-[#F0B8CD] px-3 py-2">Sex</th>
                            <th className="border-b border-[#F0B8CD] px-3 py-2">Course</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0B8CD]/60 font-body text-[14.5px]">
                          {docResult.extractedRecords.map((r, idx) => (
                            <tr key={idx} className="hover:bg-[#FFF7FA]">
                              <td className="px-3 py-1.5 font-bold text-[#2D1A22]">
                                {r.lastName}, {r.firstName} {r.middleName}
                              </td>
                              <td className="px-3 py-1.5 text-[#4A2B38] tabular-nums">
                                {r.dobMonth} {r.dobDate || ''}, {r.dobYear || ''}
                              </td>
                              <td className="px-3 py-1.5 text-[#2D1A22]">{r.sex}</td>
                              <td className="px-3 py-1.5 text-[#4A2B38]">{r.course || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 3: RA 11261 GUIDE */}
      {subMode === 'ai-assistant' && (
        <div className="card-rose overflow-hidden rounded-xl border border-[#F0B8CD] bg-white">
          <div className="border-b border-[#F0B8CD] bg-[#FBDCE8] px-6 py-4">
            <h2 className="font-title text-[18px] text-[#6B1235]">
              RA 11261 Compliance &amp; Transmittal Guide
            </h2>
            <p className="mt-0.5 font-subtitle text-[14px] text-[#7A4258]">
              Prepared using your saved {monthName} {year} and annual consolidated totals
            </p>
          </div>

          <div className="p-6 space-y-5">
            <div className="flex flex-wrap gap-2">
              {[
                {
                  label: 'Draft DILG / DICT Monthly Transmittal Letter',
                  prompt: `Draft a formal Barangay Batong Malake, Los Baños, Laguna transmittal letter addressed to the Municipal DILG / DICT Office submitting the ${monthName} ${year} RA 11261 First Time Jobseekers Monthly and Consolidated Reports using the exact current counts.`,
                },
                {
                  label: 'Summarize Annual Trends',
                  prompt: `Provide a concise narrative summary of Barangay Batong Malake's ${year} RA 11261 First Time Jobseekers beneficiaries by sex, educational level, and OSY status based on the consolidated totals.`,
                },
                {
                  label: 'RA 11261 Verification Checklist',
                  prompt:
                    'Give a crisp barangay clerk checklist of eligibility requirements and documentary proofs needed before issuing a Barangay Certification under RA 11261.',
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => runAssistantPrompt(preset.prompt, 'transmittal')}
                  className="rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-3.5 py-2 font-ui text-[13px] font-semibold text-[#7A173D] transition-colors hover:bg-[#F4BBD1]"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAssistantPrompt(assistPrompt, 'general');
              }}
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <input
                type="text"
                value={assistPrompt}
                onChange={(e) => setAssistPrompt(e.target.value)}
                placeholder="Ask about DILG submission formatting, transmittal memos, or RA 11261 rules..."
                className="flex-1 rounded-lg border border-[#F0B8CD] bg-white px-3.5 py-2.5 font-body text-[15px] text-[#2D1A22] placeholder:text-[#7A4258]/70 focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!assistPrompt.trim() || assistLoading}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C23568] px-5 py-2.5 font-ui text-[13.5px] font-semibold text-white transition-colors hover:bg-[#A32453] disabled:opacity-45 whitespace-nowrap"
              >
                {assistLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Ask Guide
              </button>
            </form>

            {assistError && (
              <div className="rounded-lg border border-[#B91C3C]/30 bg-[#FDECEF] p-3.5 font-body text-[15px] text-[#B91C3C]">
                {assistError}
              </div>
            )}

            {assistReply && (
              <div className="rounded-xl border border-[#F0B8CD] bg-[#FFF7FA] p-5 whitespace-pre-wrap font-body text-[15.5px] leading-relaxed text-[#2D1A22]">
                {assistReply}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
