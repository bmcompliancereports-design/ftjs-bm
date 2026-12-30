import React, { useRef, useState } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  FolderOpen,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import type { BarangaySettings } from '../types';
import { DEFAULT_SETTINGS } from '../utils/ftjsLogic';
import { fileToDataUrl } from '../utils/imageProcessor';
import { BarangaySeal } from './BarangaySeal';

interface SettingsModalProps {
  open: boolean;
  settings: BarangaySettings;
  monthName: string;
  year: number;
  monthRecordCount: number;
  onClose: () => void;
  onSave: (next: BarangaySettings) => Promise<void>;
  onDownloadExcelCopy: () => void;
  onSaveBackupFile: () => Promise<void>;
  onOpenBackupFile: (file: File) => Promise<void>;
  onLoadSampleData: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  monthName,
  year,
  monthRecordCount,
  onClose,
  onSave,
  onDownloadExcelCopy,
  onSaveBackupFile,
  onOpenBackupFile,
  onLoadSampleData,
}) => {
  const [draft, setDraft] = useState<BarangaySettings>(settings);
  const [saving, setSaving] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const backupFileRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) {
      setDraft(settings);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleUploadAsset = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'sealDataUrl' | 'signatureDataUrl'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    setDraft((prev) => ({ ...prev, [field]: dataUrl }));
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSampleClick = async () => {
    setLoadingSample(true);
    try {
      await onLoadSampleData();
      onClose();
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2D1A22]/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Barangay Settings"
    >
      <form
        onSubmit={handleSubmit}
        className="card-rose flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#F0B8CD] bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#F0B8CD] bg-[#FBDCE8] px-6 py-4">
          <div>
            <h2 className="font-major-title text-[19px] sm:text-[21px] text-[#5E1230]">
              Barangay &amp; Report Settings
            </h2>
            <p className="font-subtitle mt-0.5 text-[14px] text-[#7A4258]">
              Customize official circular seal, Chairman e-signature, signatories, and record
              backups
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings modal"
            className="rounded-lg p-1.5 text-[#6B1235] transition-colors hover:bg-white/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Official Seal & E-Signature */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-[#F0B8CD] bg-[#FFF7FA] p-4">
              <div className="flex items-center justify-between">
                <span className="font-title text-[14.5px] text-[#5E1230]">
                  Official Circular Seal
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({ ...p, sealDataUrl: DEFAULT_SETTINGS.sealDataUrl }))
                  }
                  className="inline-flex items-center gap-1 font-ui text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7A4258] hover:text-[#6B1235]"
                >
                  <RotateCcw className="h-3 w-3" /> Default
                </button>
              </div>
              <div className="mt-3 flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-[#F0B8CD] bg-white p-1 shadow-2xs">
                  <BarangaySeal
                    src={draft.sealDataUrl}
                    alt="Barangay Seal preview"
                    className="h-full w-full rounded-full object-contain"
                  />
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-3 py-1.5 font-ui text-[13px] font-semibold text-[#7A173D] transition-colors hover:bg-[#F4BBD1]">
                  <Upload className="h-3.5 w-3.5" />
                  Replace Seal
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleUploadAsset(e, 'sealDataUrl')}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-[#F0B8CD] bg-[#FFF7FA] p-4">
              <div className="flex items-center justify-between">
                <span className="font-title text-[14.5px] text-[#5E1230]">
                  Chairman E-Signature
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({ ...p, signatureDataUrl: DEFAULT_SETTINGS.signatureDataUrl }))
                  }
                  className="inline-flex items-center gap-1 font-ui text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7A4258] hover:text-[#6B1235]"
                >
                  <RotateCcw className="h-3 w-3" /> Remove
                </button>
              </div>
              <div className="mt-3 flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-[#F0B8CD] bg-white p-1">
                  {draft.signatureDataUrl ? (
                    <img
                      src={draft.signatureDataUrl}
                      alt="Chairman E-Signature preview"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <span className="font-ui text-[10px] text-[#7A4258]">None</span>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-3 py-1.5 font-ui text-[13px] font-semibold text-[#7A173D] transition-colors hover:bg-[#F4BBD1]">
                    <Upload className="h-3.5 w-3.5" />
                    {draft.signatureDataUrl ? 'Replace PNG' : 'Upload PNG'}
                    <input
                      type="file"
                      accept="image/png"
                      onChange={(e) => handleUploadAsset(e, 'signatureDataUrl')}
                      className="sr-only"
                    />
                  </label>
                  <label className="flex items-center gap-2 font-body text-[14px] text-[#4A2B38]">
                    <input
                      type="checkbox"
                      checked={draft.showSignature}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, showSignature: e.target.checked }))
                      }
                      className="rounded border-[#F0B8CD] accent-[#C23568]"
                    />
                    Show overlay on reports
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Barangay Header Details */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="block">
              <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                Barangay Name
              </span>
              <input
                type="text"
                value={draft.barangayName}
                onChange={(e) => setDraft((p) => ({ ...p, barangayName: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#F0B8CD] px-3 py-2 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                Municipality / Province
              </span>
              <input
                type="text"
                value={draft.municipalityProvince}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, municipalityProvince: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-[#F0B8CD] px-3 py-2 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
              />
            </label>
          </div>

          {/* Officials / Signatories */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="block">
              <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                Prepared By (Name)
              </span>
              <input
                type="text"
                value={draft.preparedByName}
                onChange={(e) => setDraft((p) => ({ ...p, preparedByName: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#F0B8CD] px-3 py-2 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                Prepared By (Title)
              </span>
              <input
                type="text"
                value={draft.preparedByTitle}
                onChange={(e) => setDraft((p) => ({ ...p, preparedByTitle: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#F0B8CD] px-3 py-2 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                Noted By (Name)
              </span>
              <input
                type="text"
                value={draft.notedByName}
                onChange={(e) => setDraft((p) => ({ ...p, notedByName: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#F0B8CD] px-3 py-2 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                Noted By (Title)
              </span>
              <input
                type="text"
                value={draft.notedByTitle}
                onChange={(e) => setDraft((p) => ({ ...p, notedByTitle: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#F0B8CD] px-3 py-2 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
              />
            </label>
          </div>

          <label className="block">
            <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
              Official Form Note Text
            </span>
            <textarea
              rows={2}
              value={draft.noteText}
              onChange={(e) => setDraft((p) => ({ ...p, noteText: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#F0B8CD] px-3 py-2 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:ring-2 focus:ring-[#E0638E]/25 focus:outline-none"
            />
          </label>

          {/* Records & Backup Tools (Moved cleanly out of main FTJS Dashboard) */}
          <div className="rounded-xl border border-[#F0B8CD] bg-[#FFF7FA] p-4 space-y-3">
            <div>
              <h3 className="font-title text-[15px] text-[#5E1230]">Records &amp; Backup Tools</h3>
              <p className="font-subtitle text-[13.5px] text-[#7A4258]">
                Export a spreadsheet copy for {monthName} {year} or save and restore your office
                records backup file
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onDownloadExcelCopy}
                disabled={monthRecordCount === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-3.5 py-2 font-ui text-[13px] font-semibold text-[#7A173D] transition-colors hover:bg-[#F4BBD1] disabled:opacity-45"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#C23568]" />
                Download Excel Copy
              </button>
              <button
                type="button"
                onClick={() => void onSaveBackupFile()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-white px-3.5 py-2 font-ui text-[13px] font-semibold text-[#6B1235] transition-colors hover:bg-[#FBDCE8]/60"
              >
                <Download className="h-3.5 w-3.5 text-[#C23568]" />
                Save Backup File
              </button>
              <button
                type="button"
                onClick={() => backupFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-white px-3.5 py-2 font-ui text-[13px] font-semibold text-[#6B1235] transition-colors hover:bg-[#FBDCE8]/60"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#C23568]" />
                Open Backup File
              </button>
              <input
                ref={backupFileRef}
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    void onOpenBackupFile(f).then(() => onClose());
                  }
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* Discreet Testing Tools */}
          <div className="border-t border-[#F0B8CD] pt-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-ui text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#7A4258]">
                Testing Tools
              </h3>
              <p className="font-subtitle text-[13px] text-[#7A4258]">
                Load sample December 2026 records for training or report preview
              </p>
            </div>
            <button
              type="button"
              onClick={handleLoadSampleClick}
              disabled={loadingSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-white px-3.5 py-2 font-ui text-[12.5px] font-semibold text-[#7A173D] transition-colors hover:bg-[#F9D3E2] disabled:opacity-50"
            >
              <Database className="h-3.5 w-3.5 text-[#C23568]" />
              {loadingSample ? 'Loading...' : 'Load Sample Data'}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#F0B8CD] bg-[#FFF7FA] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#F0B8CD] bg-white px-4 py-2 font-ui text-[13.5px] font-semibold text-[#6B1235] transition-colors hover:bg-[#FBDCE8]/50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#C23568] px-4 py-2 font-ui text-[13.5px] font-semibold text-white transition-colors hover:bg-[#A32453] disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
};
