import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileDown,
  FileSpreadsheet,
  FolderArchive,
  HardDrive,
  Loader2,
  Upload,
} from 'lucide-react';
import type { BarangaySettings, ConsolidatedSummary, FTJSRecord } from '../types';
import { MONTHS } from '../utils/ftjsLogic';
import { generateConsolidatedDocxBlob, generateMonthlyDocxBlob } from '../utils/docxExporter';
import { exportFullBackup, importFullBackup } from '../utils/indexedDb';
import { triggerBlobDownload } from '../utils/printHelper';

interface BackupRestoreViewProps {
  year: number;
  monthIndex: number;
  totalRecordCount: number;
  monthRecords: FTJSRecord[];
  consolidatedSummary: ConsolidatedSummary;
  settings: BarangaySettings;
  onDownloadExcelCopy: () => void;
  onBackupRestored: () => Promise<void>;
}

export const BackupRestoreView: React.FC<BackupRestoreViewProps> = ({
  year,
  monthIndex,
  totalRecordCount,
  monthRecords,
  consolidatedSummary,
  settings,
  onDownloadExcelCopy,
  onBackupRestored,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [pendingReplaceFile, setPendingReplaceFile] = useState<File | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const monthName = MONTHS[monthIndex]?.full ?? 'DECEMBER';
  const monthCode = MONTHS[monthIndex]?.code ?? 'DEC';

  const handleSaveBackup = async () => {
    setBusyAction('backup');
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const payload = await exportFullBackup();
      const fileName = `BM_FTJS_Backup_${year}_${monthCode}.json`;
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      triggerBlobDownload(blob, fileName);
      setStatusMsg(
        `Saved "${fileName}" with ${payload.records.length} record(s) and ${payload.photos.length} applicant photo(s).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save backup file.');
    } finally {
      setBusyAction(null);
    }
  };

  const executeRestore = async (file: File, mode: 'merge' | 'replace') => {
    setBusyAction('restore');
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await importFullBackup(parsed, mode);
      await onBackupRestored();
      setStatusMsg(
        `Restored ${res.recordsImported} record(s) and ${res.photosImported} photo(s) from "${file.name}".`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not read backup file. Please choose a valid .json backup.'
      );
    } finally {
      setBusyAction(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    if (restoreMode === 'replace') {
      setPendingReplaceFile(file);
      return;
    }
    await executeRestore(file, 'merge');
  };

  const handleDownloadMonthlyDocx = async () => {
    setBusyAction('monthly');
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const fileName = `FTJS_${monthName}_${year}_Monthly.docx`;
      const blob = await generateMonthlyDocxBlob(monthRecords, monthIndex, year, settings);
      triggerBlobDownload(blob, fileName);
      setStatusMsg(`Downloaded ${fileName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate Monthly Word file.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadConsolidatedDocx = async () => {
    setBusyAction('consolidated');
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const fileName = `FTJS_${monthName}_${year}_Consolidated.docx`;
      const blob = await generateConsolidatedDocxBlob(consolidatedSummary, monthIndex, settings);
      triggerBlobDownload(blob, fileName);
      setStatusMsg(`Downloaded ${fileName}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate Consolidated Word file.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Editorial Header Card */}
      <div
        className="panel reveal overflow-hidden"
        style={{ '--i': 0 } as React.CSSProperties}
      >
        <div className="editorial-pink-crest px-6 py-6 sm:px-8 text-white">
          <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-[#C23568] shadow-md ring-2 ring-[#FBDCE8]/70">
                <HardDrive className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-major-title text-[20px] sm:text-[23px] !text-white">
                  BARANGAY BACKUP &amp; FILE ARCHIVE
                </h2>
                <p className="mt-1 font-subtitle text-[14.5px] !text-[#FDEEF4]">
                  Keep safe copies of all FTJS records, applicant photos, and official reports on
                  your computer, USB flash drive, or personal Google Drive folder.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3 rounded-xl border border-white/25 bg-white/12 px-4 py-2.5 text-left">
              <div>
                <div className="font-ui text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#FBDCE8]">
                  Saved on This Device
                </div>
                <div className="mt-0.5 flex items-baseline gap-1.5">
                  <span className="stat-figure text-[24px] !text-white">{totalRecordCount}</span>
                  <span className="font-ui text-[12px] font-semibold text-[#FDEEF4]">
                    total record{totalRecordCount === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-[#2E7D62]/30 bg-[#EBF7F2] px-4 py-3 font-body text-[15px] text-[#2E7D62]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[#B91C3C]/30 bg-[#FDECEF] px-4 py-3 font-body text-[15px] text-[#B91C3C]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Save & Restore Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Save Full Office Backup */}
        <div
          className="panel panel-hover reveal flex flex-col justify-between overflow-hidden"
          style={{ '--i': 1 } as React.CSSProperties}
        >
          <div>
            <div className="border-b border-[#F0B8CD]/75 bg-[#FBDCE8]/85 px-5 py-3.5">
              <h3 className="font-title text-[17px] text-[#5E1230]">Save Full Backup File</h3>
              <p className="font-subtitle mt-0.5 text-[14px] text-[#7A4258]">
                Includes every year, month, applicant photo, and Barangay Settings
              </p>
            </div>
            <div className="space-y-3 p-5 font-body text-[15.5px] leading-relaxed text-[#4A2B38]">
              <p>
                Download one portable backup file (<strong className="font-ui text-[13.5px]">.json</strong>)
                at the end of every month so your barangay records stay protected even if you
                switch computers or clear your browser.
              </p>
              <div className="rounded-lg border border-[#F0B8CD]/80 bg-[#FFF7FA] px-3.5 py-2.5 text-[14.5px] text-[#6B1235]">
                Tip: Copy the downloaded backup file into your USB drive or drag it into your
                personal Google Drive folder anytime — no sign-in setup needed.
              </div>
            </div>
          </div>
          <div className="border-t border-[#F0B8CD]/70 bg-[#FFF7FA] px-5 py-4">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSaveBackup}
              className="btn btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-ui text-[13.5px] font-semibold disabled:opacity-50"
            >
              {busyAction === 'backup' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Save Backup File ({year})
            </button>
          </div>
        </div>

        {/* Restore Saved Backup */}
        <div
          className="panel panel-hover reveal flex flex-col justify-between overflow-hidden"
          style={{ '--i': 2 } as React.CSSProperties}
        >
          <div>
            <div className="border-b border-[#F0B8CD]/75 bg-[#FBDCE8]/85 px-5 py-3.5">
              <h3 className="font-title text-[17px] text-[#5E1230]">Restore Saved Backup</h3>
              <p className="font-subtitle mt-0.5 text-[13.5px] text-[#7A4258]">
                Load records and photos from a previously saved backup file
              </p>
            </div>
            <div className="space-y-3.5 p-5">
              <p className="font-body text-[15px] leading-relaxed text-[#4A2B38]">
                Moving to another office PC or recovering older records? Choose how you want to
                restore your saved <strong className="font-ui text-[13.5px]">.json</strong> backup:
              </p>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors ${
                    restoreMode === 'merge'
                      ? 'border-[#C23568] bg-[#FDEEF4]'
                      : 'border-[#F0B8CD] bg-white hover:bg-[#FFF7FA]'
                  }`}
                >
                  <input
                    type="radio"
                    name="restoreMode"
                    value="merge"
                    checked={restoreMode === 'merge'}
                    onChange={() => setRestoreMode('merge')}
                    className="mt-1 accent-[#C23568]"
                  />
                  <div>
                    <div className="font-ui text-[13px] font-bold text-[#5E1230]">
                      Merge (Recommended)
                    </div>
                    <div className="font-body text-[13.5px] text-[#7A4258]">
                      Adds backup records without erasing current entries
                    </div>
                  </div>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors ${
                    restoreMode === 'replace'
                      ? 'border-[#B91C3C] bg-[#FDECEF]'
                      : 'border-[#F0B8CD] bg-white hover:bg-[#FFF7FA]'
                  }`}
                >
                  <input
                    type="radio"
                    name="restoreMode"
                    value="replace"
                    checked={restoreMode === 'replace'}
                    onChange={() => setRestoreMode('replace')}
                    className="mt-1 accent-[#B91C3C]"
                  />
                  <div>
                    <div className="font-ui text-[13px] font-bold text-[#5E1230]">
                      Replace All
                    </div>
                    <div className="font-body text-[13.5px] text-[#7A4258]">
                      Clears this device first, then loads the backup
                    </div>
                  </div>
                </label>
              </div>
            </div>
          </div>

          <div className="border-t border-[#F0B8CD]/70 bg-[#FFF7FA] px-5 py-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                void handleFileSelected(file);
              }}
            />
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => fileInputRef.current?.click()}
              className="btn btn-secondary inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-ui text-[13.5px] font-semibold disabled:opacity-50"
            >
              {busyAction === 'restore' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4 text-[#C23568]" />
              )}
              Open Backup File (.json)
            </button>
          </div>
        </div>
      </div>

      {/* Quick Report Filing & Spreadsheet Archive */}
      <div
        className="panel reveal overflow-hidden"
        style={{ '--i': 3 } as React.CSSProperties}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0B8CD]/75 bg-[#FBDCE8]/85 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FolderArchive className="h-4 w-4 text-[#C23568]" />
            <h3 className="font-title text-[17px] text-[#5E1230]">
              Quick Report Downloads — {monthName} {year}
            </h3>
          </div>
          <span className="font-subtitle text-[13.5px] text-[#7A4258]">
            {monthRecords.length} record{monthRecords.length === 1 ? '' : 's'} in {monthName} ·{' '}
            {consolidatedSummary.grandTotal.total} annual total
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 p-5 md:grid-cols-3">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleDownloadMonthlyDocx}
            className="flex items-center gap-3 rounded-xl border border-[#F0B8CD] bg-[#FFF7FA] p-4 text-left transition-all hover:border-[#C23568] hover:bg-[#FDEEF4] disabled:opacity-50"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#C23568] text-white">
              {busyAction === 'monthly' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileDown className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="font-ui text-[13.5px] font-bold text-[#5E1230]">
                Monthly Report (.docx)
              </div>
              <div className="truncate font-body text-[13.5px] text-[#7A4258]">
                Long Bond Landscape · {monthName} {year}
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleDownloadConsolidatedDocx}
            className="flex items-center gap-3 rounded-xl border border-[#F0B8CD] bg-[#FFF7FA] p-4 text-left transition-all hover:border-[#C23568] hover:bg-[#FDEEF4] disabled:opacity-50"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F9D3E2] text-[#7A173D]">
              {busyAction === 'consolidated' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileDown className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="font-ui text-[13.5px] font-bold text-[#5E1230]">
                Consolidated Report (.docx)
              </div>
              <div className="truncate font-body text-[13.5px] text-[#7A4258]">
                Long Bond Portrait · Annual {year}
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={onDownloadExcelCopy}
            className="flex items-center gap-3 rounded-xl border border-[#F0B8CD] bg-[#FFF7FA] p-4 text-left transition-all hover:border-[#C23568] hover:bg-[#FDEEF4] disabled:opacity-50"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#F0B8CD] bg-white text-[#C23568]">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="font-ui text-[13.5px] font-bold text-[#5E1230]">
                Excel Roster Copy (.csv)
              </div>
              <div className="truncate font-body text-[13.5px] text-[#7A4258]">
                Full internal roster with Ñ preserved
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Confirmation Modal for Replace All */}
      {pendingReplaceFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2D1A22]/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm replace all records"
        >
          <div className="card-rose w-full max-w-md rounded-xl border border-[#F0B8CD] bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C3C]" />
              <div>
                <h3 className="font-title text-[17px] text-[#5E1230]">
                  Replace all records on this device?
                </h3>
                <p className="mt-1.5 font-body text-[15px] leading-relaxed text-[#4A2B38]">
                  This will clear your current saved records and replace them with{' '}
                  <strong>{pendingReplaceFile.name}</strong>. Choose Merge instead if you want to
                  keep existing records.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingReplaceFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="rounded-lg border border-[#F0B8CD] bg-white px-4 py-2 font-ui text-[13.5px] font-semibold text-[#6B1235] hover:bg-[#FFF7FA]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const file = pendingReplaceFile;
                  setPendingReplaceFile(null);
                  await executeRestore(file, 'replace');
                }}
                className="rounded-lg bg-[#B91C3C] px-4 py-2 font-ui text-[13.5px] font-semibold text-white hover:bg-[#991632]"
              >
                Replace Records
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
