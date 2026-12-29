import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  RotateCcw,
  RotateCw,
  Unlock,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DuplicateMatch, FTJSRecord, StoredPhoto } from '../types';
import {
  MONTHS,
  calculateAgeForReportingMonth,
  toUpperPreserveEnie,
} from '../utils/ftjsLogic';
import { compressImageForOcr } from '../utils/imageProcessor';
import { getPhotoById, savePhoto } from '../utils/indexedDb';

interface PhotoPreviewDrawerProps {
  record: FTJSRecord | null;
  recordIndex: number;
  totalRecords: number;
  duplicateMatch?: DuplicateMatch;
  onClose: () => void;
  onUpdate: (updated: FTJSRecord) => void;
  onNavigate: (direction: 'prev' | 'next') => void;
}

export const PhotoPreviewDrawer: React.FC<PhotoPreviewDrawerProps> = ({
  record,
  recordIndex,
  totalRecords,
  duplicateMatch,
  onClose,
  onUpdate,
  onNavigate,
}) => {
  const [photo, setPhoto] = useState<StoredPhoto | null>(null);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    if (!record?.photoId) {
      setPhoto(null);
      return;
    }
    let cancelled = false;
    setLoadingPhoto(true);
    getPhotoById(record.photoId)
      .then((found) => {
        if (!cancelled) setPhoto(found ?? null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPhoto(false);
      });
    return () => {
      cancelled = true;
    };
  }, [record?.id, record?.photoId]);

  if (!record) return null;

  const isLowConf = (field: string) => record.lowConfidenceFields.includes(field);

  const patchField = <K extends keyof FTJSRecord>(key: K, value: FTJSRecord[K]) => {
    const next: FTJSRecord = {
      ...record,
      [key]: value,
      lowConfidenceFields: record.lowConfidenceFields.filter((f) => f !== key),
    };
    if (!next.ageManualOverride && (key === 'dobMonth' || key === 'dobDate' || key === 'dobYear')) {
      next.age = calculateAgeForReportingMonth(
        next.dobMonth,
        next.dobDate,
        next.dobYear,
        next.monthIndex,
        next.year
      );
    }
    onUpdate(next);
  };

  const handleAttachPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const { photo: compressed } = await compressImageForOcr(file);
      await savePhoto(compressed);
      setPhoto(compressed);
      onUpdate({ ...record, photoId: compressed.id });
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#2D1A22]/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Beneficiary Verification and Original Photo Drawer"
    >
      <div className="flex h-full w-full max-w-5xl flex-col bg-white shadow-2xl border-l border-[#F0B8CD]">
        {/* Drawer Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0B8CD] bg-[#FBDCE8] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="truncate font-major-title text-[18px] sm:text-[21px] text-[#5E1230]">
              {record.lastName || 'UNTITLED'}, {record.firstName || 'APPLICANT'}{' '}
              {record.middleName}
            </h2>
            <p className="font-subtitle mt-0.5 text-[14px] text-[#7A4258] tabular-nums">
              Record {recordIndex + 1} of {totalRecords} · {MONTHS[record.monthIndex]?.full}{' '}
              {record.year}
              {record.overallConfidence !== null && ` · Match Quality ${record.overallConfidence}%`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('prev')}
              disabled={recordIndex <= 0}
              aria-label="Previous record"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#F0B8CD] bg-white text-[#6B1235] transition-colors hover:bg-[#FFF7FA] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('next')}
              disabled={recordIndex >= totalRecords - 1}
              aria-label="Next record"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#F0B8CD] bg-white text-[#6B1235] transition-colors hover:bg-[#FFF7FA] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => patchField('verified', !record.verified)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-ui text-[13px] font-semibold whitespace-nowrap transition-colors ${
                record.verified
                  ? 'bg-[#2E7D62] text-white hover:bg-[#24644E]'
                  : 'border border-[#F0B8CD] bg-[#F9D3E2] text-[#7A173D] hover:bg-[#F4BBD1]'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {record.verified ? 'Verified' : 'Mark Verified'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#6B1235] hover:bg-white/70"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Split Body: Left Original Photo Viewer | Right Editable Fields */}
        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
          {/* Left: Photo Preview */}
          <div className="flex min-h-[260px] flex-col border-b border-[#F0B8CD] bg-[#2D1A22] lg:col-span-6 lg:border-r lg:border-b-0">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-[#FFF7FA]">
              <span className="font-subtitle text-[14px] !text-[#FBDCE8]">
                Original Applicant Info Data Sheet
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  aria-label="Zoom out"
                  className="rounded p-1.5 hover:bg-white/10"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="w-11 text-center font-ui text-xs tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  aria-label="Zoom in"
                  className="rounded p-1.5 hover:bg-white/10"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
                  aria-label="Rotate left"
                  className="rounded p-1.5 hover:bg-white/10"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  aria-label="Rotate right"
                  className="rounded p-1.5 hover:bg-white/10"
                >
                  <RotateCw className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto p-6">
              {loadingPhoto ? (
                <div className="font-subtitle text-[14px] !text-[#FBDCE8]">
                  Loading form photo...
                </div>
              ) : photo ? (
                <img
                  src={photo.dataUrl}
                  alt={`Scanned data sheet for ${record.lastName}, ${record.firstName}`}
                  referrerPolicy="no-referrer"
                  style={{
                    transform: `scale(${zoom}) rotate(${rotation}deg)`,
                    transition: 'transform 160ms ease',
                  }}
                  className="max-h-full max-w-full object-contain shadow-lg"
                />
              ) : (
                <div className="max-w-xs text-center">
                  <p className="font-title text-[17px] !text-white">No form photo attached</p>
                  <p className="mt-1.5 font-subtitle text-[14px] leading-relaxed !text-[#FBDCE8]">
                    You can attach an Applicant Info Data Sheet photo anytime for barangay file
                    reference.
                  </p>
                  <label className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2 font-ui text-[13px] font-semibold text-white transition-colors hover:bg-white/20">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingPhoto ? 'Saving Photo...' : 'Attach Sheet Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAttachPhoto}
                      className="sr-only"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* Right: Structured Verification Form */}
          <div className="overflow-y-auto p-6 lg:col-span-6 space-y-5">
            {duplicateMatch && (
              <div className="flex items-start gap-2.5 rounded-lg border border-[#B91C3C]/30 bg-[#FDECEF] p-3.5 font-body text-[15px] text-[#B91C3C]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C3C]" />
                <div>
                  <p className="font-ui text-[13px] font-bold">
                    {duplicateMatch.matchType === 'EXACT'
                      ? 'Exact Duplicate Detected'
                      : 'Possible Duplicate Entry'}
                  </p>
                  <p className="mt-0.5 text-[14px] text-[#B91C3C]/90">{duplicateMatch.reason}</p>
                </div>
              </div>
            )}

            {record.ocrNotes && (
              <div className="rounded-lg border border-[#C97A2B]/35 bg-[#FEF5EA] p-3.5 font-body text-[15px] text-[#9A5817]">
                <span className="font-ui text-[12.5px] font-bold">Review Note: </span>
                {record.ocrNotes}
              </div>
            )}

            <div>
              <h3 className="font-title text-[17px] text-[#5E1230]">
                Official DILG / DICT Roster Fields
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    Last Name (Ñ preserved)
                  </span>
                  <input
                    type="text"
                    value={record.lastName}
                    onChange={(e) => patchField('lastName', e.target.value)}
                    onBlur={(e) => patchField('lastName', toUpperPreserveEnie(e.target.value))}
                    className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 font-body text-[15px] uppercase text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none ${
                      isLowConf('lastName')
                        ? 'border-[#C97A2B] bg-[#FEF5EA]'
                        : 'border-[#F0B8CD] bg-white'
                    }`}
                  />
                </label>
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    First Name
                  </span>
                  <input
                    type="text"
                    value={record.firstName}
                    onChange={(e) => patchField('firstName', e.target.value)}
                    onBlur={(e) => patchField('firstName', toUpperPreserveEnie(e.target.value))}
                    className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 font-body text-[15px] uppercase text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none ${
                      isLowConf('firstName')
                        ? 'border-[#C97A2B] bg-[#FEF5EA]'
                        : 'border-[#F0B8CD] bg-white'
                    }`}
                  />
                </label>
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    Middle Name (optional)
                  </span>
                  <input
                    type="text"
                    value={record.middleName}
                    onChange={(e) => patchField('middleName', e.target.value)}
                    onBlur={(e) => patchField('middleName', toUpperPreserveEnie(e.target.value))}
                    className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 font-body text-[15px] uppercase text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none ${
                      isLowConf('middleName')
                        ? 'border-[#C97A2B] bg-[#FEF5EA]'
                        : 'border-[#F0B8CD] bg-white'
                    }`}
                  />
                </label>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    DOB Month
                  </span>
                  <select
                    value={record.dobMonth}
                    onChange={(e) => patchField('dobMonth', e.target.value)}
                    className={`mt-1 w-full rounded-lg border px-2 py-1.5 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none ${
                      isLowConf('dobMonth')
                        ? 'border-[#C97A2B] bg-[#FEF5EA]'
                        : 'border-[#F0B8CD] bg-white'
                    }`}
                  >
                    <option value="">--</option>
                    {MONTHS.map((m) => (
                      <option key={m.full} value={m.full}>
                        {m.full}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    DOB Date
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={record.dobDate ?? ''}
                    onChange={(e) =>
                      patchField('dobDate', e.target.value ? Number(e.target.value) : null)
                    }
                    className="mt-1 w-full rounded-lg border border-[#F0B8CD] px-2.5 py-1.5 font-body text-[15px] text-[#2D1A22] tabular-nums focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    DOB Year
                  </span>
                  <input
                    type="number"
                    min={1950}
                    max={2026}
                    value={record.dobYear ?? ''}
                    onChange={(e) =>
                      patchField('dobYear', e.target.value ? Number(e.target.value) : null)
                    }
                    className="mt-1 w-full rounded-lg border border-[#F0B8CD] px-2.5 py-1.5 font-body text-[15px] text-[#2D1A22] tabular-nums focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
                  />
                </label>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                      Age
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextManual = !record.ageManualOverride;
                        const updated: FTJSRecord = {
                          ...record,
                          ageManualOverride: nextManual,
                          age: nextManual
                            ? record.age
                            : calculateAgeForReportingMonth(
                                record.dobMonth,
                                record.dobDate,
                                record.dobYear,
                                record.monthIndex,
                                record.year
                              ),
                        };
                        onUpdate(updated);
                      }}
                      className="inline-flex items-center gap-1 font-ui text-[10.5px] font-bold uppercase tracking-[0.05em] text-[#C23568] hover:text-[#A32453] hover:underline"
                      title="Toggle auto-calculation vs manual override"
                    >
                      {record.ageManualOverride ? (
                        <>
                          <Unlock className="h-3 w-3" /> Manual
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" /> Auto
                        </>
                      )}
                    </button>
                  </div>
                  <input
                    type="number"
                    min={10}
                    max={99}
                    disabled={!record.ageManualOverride}
                    value={record.age ?? ''}
                    onChange={(e) =>
                      patchField('age', e.target.value ? Number(e.target.value) : null)
                    }
                    className="mt-1 w-full rounded-lg border border-[#F0B8CD] px-2.5 py-1.5 font-body text-[15px] text-[#2D1A22] tabular-nums disabled:bg-[#FFF7FA] disabled:text-[#7A4258] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    Sex / Gender
                  </span>
                  <select
                    value={record.sex}
                    onChange={(e) => patchField('sex', e.target.value as FTJSRecord['sex'])}
                    className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none ${
                      record.sex === '' ? 'border-[#C97A2B] bg-[#FEF5EA]' : 'border-[#F0B8CD] bg-white'
                    }`}
                  >
                    <option value="">Not readable: please select</option>
                    <option value="M">M (Male)</option>
                    <option value="F">F (Female)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    Educational Level
                  </span>
                  <select
                    value={record.educationalLevel}
                    onChange={(e) =>
                      patchField('educationalLevel', e.target.value as FTJSRecord['educationalLevel'])
                    }
                    className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none ${
                      record.educationalLevel === '' ? 'border-[#C97A2B] bg-[#FEF5EA]' : 'border-[#F0B8CD] bg-white'
                    }`}
                  >
                    <option value="">Not readable: please select</option>
                    <option value="COLLEGE">College</option>
                    <option value="ELEM_HS">Elementary / High School</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    Out of School Youth
                  </span>
                  <select
                    value={record.osy}
                    onChange={(e) => patchField('osy', e.target.value as 'YES' | 'NO')}
                    className="mt-1 w-full rounded-lg border border-[#F0B8CD] bg-white px-2.5 py-1.5 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
                  >
                    <option value="NO">NO</option>
                    <option value="YES">YES</option>
                  </select>
                </label>
              </div>

              <label className="mt-3 block">
                <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                  Course / Degree (optional)
                </span>
                <input
                  type="text"
                  value={record.course}
                  onChange={(e) => patchField('course', e.target.value)}
                  onBlur={(e) => patchField('course', toUpperPreserveEnie(e.target.value))}
                  placeholder="e.g., BS MECHANICAL ENGINEERING"
                  className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 font-body text-[15px] uppercase text-[#2D1A22] placeholder:text-[#7A4258]/70 focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none ${
                    isLowConf('course')
                      ? 'border-[#C97A2B] bg-[#FEF5EA]'
                      : 'border-[#F0B8CD] bg-white'
                  }`}
                />
              </label>
            </div>

            {/* Internal Barangay Reference Only */}
            <div className="border-t border-[#F0B8CD] pt-4">
              <h3 className="font-title text-[17px] text-[#5E1230]">
                Internal Barangay Reference Only
              </h3>
              <p className="mt-0.5 font-subtitle text-[14px] text-[#7A4258]">
                Saved privately on this computer for Barangay Batong Malake files. Never included as
                columns in official DILG/DICT Monthly or Consolidated exports.
              </p>

              <div className="mt-3 space-y-3">
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    Home Address
                  </span>
                  <input
                    type="text"
                    value={record.address}
                    onChange={(e) => patchField('address', e.target.value)}
                    placeholder="Purok / Street, Brgy. Batong Malake, Los Baños, Laguna"
                    className="mt-1 w-full rounded-lg border border-[#F0B8CD] bg-[#FFF7FA] px-2.5 py-1.5 font-body text-[15px] text-[#2D1A22] placeholder:text-[#7A4258]/70 focus:border-[#C23568] focus:bg-white focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                    Contact Number / Email
                  </span>
                  <input
                    type="text"
                    value={record.contactInfo}
                    onChange={(e) => patchField('contactInfo', e.target.value)}
                    placeholder="09XX-XXX-XXXX"
                    className="mt-1 w-full rounded-lg border border-[#F0B8CD] bg-[#FFF7FA] px-2.5 py-1.5 font-body text-[15px] text-[#2D1A22] placeholder:text-[#7A4258]/70 focus:border-[#C23568] focus:bg-white focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
