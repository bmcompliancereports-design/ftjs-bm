import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  FileSpreadsheet,
  HardDrive,
  Menu,
  Play,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import type { ActiveTab, BarangaySettings, FTJSRecord } from './types';
import {
  DEFAULT_SETTINGS,
  MONTHS,
  computeConsolidatedSummary,
  detectDuplicates,
  generateRecordsCsv,
} from './utils/ftjsLogic';
import { buildDec2026SampleRecords } from './utils/sampleData';
import {
  deleteRecordById,
  exportFullBackup,
  getAllRecords,
  getSettings,
  importFullBackup,
  saveRecord,
  saveRecordsBatch,
  saveSettings,
} from './utils/indexedDb';
import { triggerBlobDownload } from './utils/printHelper';
import { BarangaySeal } from './components/BarangaySeal';
import { LogbookView } from './components/LogbookView';
import { OcrAndDocsView } from './components/OcrAndDocsView';
import { MonthlyReportView } from './components/MonthlyReportView';
import { ConsolidatedReportView } from './components/ConsolidatedReportView';
import { BackupRestoreView } from './components/BackupRestoreView';
import { SettingsModal } from './components/SettingsModal';
import { VideoGuideModal } from './components/VideoGuideModal';
import { VIDEO_GUIDE_AUDIO_SRC } from './utils/videoGuideTimeline';

const AVAILABLE_YEARS = [2024, 2025, 2026, 2027, 2028];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('logbook');
  const [year, setYear] = useState<number>(2026);
  const [monthIndex, setMonthIndex] = useState<number>(11); // DECEMBER 2026 default
  const [allRecords, setAllRecords] = useState<FTJSRecord[]>([]);
  const [settings, setSettings] = useState<BarangaySettings>(DEFAULT_SETTINGS);
  const [loadingDb, setLoadingDb] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [videoGuideOpen, setVideoGuideOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const guideAudioRef = useRef<HTMLAudioElement | null>(null);

  const handleOpenVideoGuide = () => {
    setMobileMenuOpen(false);
    // Start real voice narration synchronously inside the user click gesture for mobile & desktop autoplay
    const audio = guideAudioRef.current;
    if (audio) {
      try {
        audio.muted = false;
        audio.currentTime = 0;
        void audio.play().catch(() => {
          // Graceful visual fallback handled inside VideoGuideModal if browser blocks audio
        });
      } catch {
        // Ignore audio start errors before metadata loads
      }
    }
    setVideoGuideOpen(true);
  };

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const reloadFromDatabase = useCallback(async () => {
    const [recs, cfg] = await Promise.all([getAllRecords(), getSettings()]);
    setAllRecords(recs);
    setSettings(cfg);
  }, []);

  useEffect(() => {
    reloadFromDatabase()
      .catch((err) => console.error('Local database load error:', err))
      .finally(() => setLoadingDb(false));
  }, [reloadFromDatabase]);

  const monthRecords = useMemo(
    () =>
      allRecords
        .filter((r) => r.year === year && r.monthIndex === monthIndex)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
    [allRecords, year, monthIndex]
  );

  const yearRecords = useMemo(
    () => allRecords.filter((r) => r.year === year),
    [allRecords, year]
  );

  const duplicatesMap = useMemo(() => detectDuplicates(yearRecords), [yearRecords]);
  const consolidatedSummary = useMemo(
    () => computeConsolidatedSummary(allRecords, year),
    [allRecords, year]
  );

  const handleUpdateRecord = async (updated: FTJSRecord) => {
    await saveRecord(updated);
    setAllRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  };

  const handleDeleteRecord = async (id: string) => {
    await deleteRecordById(id);
    setAllRecords((prev) => prev.filter((r) => r.id !== id));
    showToast('Record removed.');
  };

  const handleRecordsExtracted = async (newRecords: FTJSRecord[]) => {
    await saveRecordsBatch(newRecords);
    setAllRecords((prev) => [...prev, ...newRecords]);
  };

  const handleLoadDec2026Sample = async () => {
    const existing = await getAllRecords();
    for (const rec of existing) {
      if (rec.id.startsWith('dec-2026-sample-')) {
        await deleteRecordById(rec.id);
      }
    }
    const sample = buildDec2026SampleRecords();
    await saveRecordsBatch(sample);
    await reloadFromDatabase();
    setYear(2026);
    setMonthIndex(11);
    showToast('Loaded December 2026 sample records (13 availees).');
  };

  const handleDownloadExcelCopy = () => {
    const monthName = MONTHS[monthIndex]?.full ?? 'DECEMBER';
    const csv = generateRecordsCsv(monthRecords, true);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `FTJS_${monthName}_${year}_Roster.csv`);
    showToast(`Downloaded Excel copy for ${monthName} ${year}.`);
  };

  const handleSaveBackupFile = async () => {
    const payload = await exportFullBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, `BM_FTJS_Backup_${year}_${MONTHS[monthIndex].code}.json`);
    showToast('Saved full Barangay records backup file.');
  };

  const handleOpenBackupFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await importFullBackup(parsed, 'merge');
      await reloadFromDatabase();
      showToast(
        `Restored ${res.recordsImported} record(s) and ${res.photosImported} photo(s) from backup file.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to open backup file.');
    }
  };

  const handleSaveSettings = async (next: BarangaySettings) => {
    await saveSettings(next);
    setSettings(next);
    showToast('Barangay settings saved.');
  };

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'logbook',
      label: 'FTJS Dashboard',
      subtitle: 'Monthly beneficiary summary, visual breakdown & roster verification',
      icon: ClipboardList,
    },
    {
      id: 'ocr',
      label: 'Upload Forms',
      subtitle: 'Record applicant form photos, documents & RA 11261 filing guidance',
      icon: Upload,
    },
    {
      id: 'monthly-report',
      label: 'Monthly Report',
      subtitle: 'Long Bond Landscape · Official DILG/DICT Roster',
      icon: FileSpreadsheet,
    },
    {
      id: 'consolidated-report',
      label: 'Consolidated Report',
      subtitle: 'Long Bond Portrait · Annual Summary Report',
      icon: BarChart3,
    },
    {
      id: 'drive',
      label: 'Backup & Restore',
      subtitle: 'Save portable office backups, restore records & archive DILG/DICT files',
      icon: HardDrive,
    },
  ];

  const activeNav = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  return (
    <div className="flex min-h-screen app-canvas-bg text-[#2D1A22]">
      {/* Desktop Sidebar (hidden when printing) */}
      <aside className="no-print hidden w-[272px] shrink-0 flex-col border-r border-[#F0B8CD] bg-[#FFF7FA] shadow-[0_6px_20px_rgba(158,31,79,0.09)] lg:flex">
        {/* Deep Berry Rose Sidebar Crest (#9E1F4F -> #C23568) */}
        <div className="editorial-pink-crest px-5 py-6 text-white">
          <div className="relative z-10 flex items-center gap-3.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white p-1 shadow-[0_6px_18px_rgba(94,18,48,0.32)] ring-2 ring-[#FBDCE8]/80">
              <BarangaySeal
                src={settings.sealDataUrl}
                alt="Barangay Batong Malake Official Seal"
                className="h-full w-full rounded-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="truncate font-ui text-[16px] font-bold leading-tight text-white">
                Batong Malake
              </div>
              <div className="font-subtitle mt-0.5 truncate text-[13.5px] !text-[#FDEEF4]">
                Los Baños, Laguna
              </div>
              <div className="mt-1 font-ui text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#FBDCE8]">
                RA 11261 · FTJS Portal
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Rail */}
        <nav className="flex-1 space-y-1.5 px-3.5 py-5" aria-label="Primary Navigation">
          <div className="px-3 pb-1.5 font-ui text-[11px] font-bold uppercase tracking-[0.08em] text-[#7A4258]">
            Compliance Workspace
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`group relative flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left whitespace-nowrap transition-all duration-150 font-ui text-[13.5px] ${
                  active
                    ? 'bg-[#F9D5E3] font-bold text-[#851B42] shadow-2xs'
                    : 'font-semibold text-[#2D1A22] hover:bg-[#FBDCE8]/60 hover:text-[#851B42]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1.5 bottom-1.5 w-[4px] rounded-r-full bg-[#C23568]"
                  />
                )}
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    active ? 'text-[#C23568]' : 'text-[#851B42]/70 group-hover:text-[#C23568]'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Period Ledger */}
        <div className="border-t border-[#F0B8CD] bg-[#FBDCE8]/55 px-5 py-4 space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
              Active Period
            </span>
            <span className="font-ui text-[13.5px] font-bold text-[#2D1A22] tabular-nums">
              {MONTHS[monthIndex].full} {year}
            </span>
          </div>
          <div className="flex items-baseline justify-between border-t border-[#F0B8CD]/80 pt-2.5">
            <span className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
              Annual Total
            </span>
            <span className="font-ui text-[14px] font-bold text-[#C23568] tabular-nums">
              {consolidatedSummary.grandTotal.total} records
            </span>
          </div>
          <div className="space-y-2 pt-0.5">
            <button
              type="button"
              onClick={handleOpenVideoGuide}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C23568] px-3.5 py-2.5 font-ui text-[13px] font-semibold text-white shadow-xs transition-all hover:bg-[#A32453]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Panoorin ang Gabay
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-3.5 py-2.5 font-ui text-[13px] font-semibold text-[#7A173D] transition-all hover:bg-[#F4BBD1]"
            >
              <Settings className="h-3.5 w-3.5 text-[#C23568]" />
              Barangay Settings
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#5E1230]/45 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex w-72 max-w-[85vw] flex-col bg-[#FFF7FA] shadow-2xl border-r border-[#F0B8CD]">
            <div className="editorial-pink-crest flex items-center justify-between px-4 py-4 text-white">
              <div className="relative z-10 flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white p-0.5 shadow-sm ring-2 ring-[#FBDCE8]/70">
                  <BarangaySeal
                    src={settings.sealDataUrl}
                    alt="Barangay Batong Malake Seal"
                    className="h-full w-full rounded-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="truncate font-ui text-[15px] font-bold leading-tight text-white">
                    Batong Malake
                  </div>
                  <div className="font-subtitle truncate text-[12.5px] !text-[#FDEEF4]">
                    Los Baños, Laguna
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="relative z-10 rounded-md p-1.5 text-white/95 hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1.5 p-3.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`relative flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left font-ui text-[13.5px] ${
                      active
                        ? 'bg-[#F9D5E3] font-bold text-[#851B42]'
                        : 'font-semibold text-[#2D1A22] hover:bg-[#FBDCE8]/60'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[4px] rounded-r-full bg-[#C23568]"
                      />
                    )}
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-[#C23568]' : 'text-[#851B42]/70'}`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-[#F0B8CD] bg-[#FBDCE8]/50 p-3.5 space-y-2">
              <button
                type="button"
                onClick={handleOpenVideoGuide}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C23568] px-3 py-2.5 font-ui text-[13px] font-semibold text-white shadow-xs hover:bg-[#A32453]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Panoorin ang Gabay
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSettingsOpen(true);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-3 py-2.5 font-ui text-[13px] font-semibold text-[#7A173D] hover:bg-[#F4BBD1]"
              >
                <Settings className="h-3.5 w-3.5 text-[#C23568]" />
                Barangay Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation Bar: Soft Rose Tint #FAD6E4 with #F0B5CB bottom border.
            Hamburger on left (mobile), Month + Year selectors cleanly on right — NEVER squeezes page title! */}
        <header className="no-print sticky top-0 z-30 flex min-h-[64px] items-center justify-between gap-2.5 border-b border-[#F0B5CB] bg-[#FAD6E4]/95 px-4 py-2.5 backdrop-blur-sm sm:px-8">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#F0B5CB] bg-[#FFF7FA] text-[#6B1235] transition-colors hover:bg-white lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="hidden items-center gap-2.5 lg:flex">
              <span className="font-ui text-[12px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                Barangay Batong Malake
              </span>
              <span aria-hidden="true" className="text-[#C23568]">
                ·
              </span>
              <span className="font-subtitle text-[14px] text-[#7A4258]">
                First Time Jobseekers Registry (RA 11261)
              </span>
            </div>
          </div>

          {/* Period Switcher (Month without redundant prefix + Year) & Settings trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <label className="sr-only" htmlFor="period-month-select">
              Reporting Month
            </label>
            <select
              id="period-month-select"
              value={monthIndex}
              onChange={(e) => setMonthIndex(Number(e.target.value))}
              className="h-10 rounded-lg border border-[#F0B5CB] bg-white px-2.5 sm:px-3.5 font-ui text-[13px] font-semibold text-[#2D1A22] transition-colors hover:border-[#C23568] focus:border-[#C23568] focus:outline-none focus:ring-2 focus:ring-[#E0638E]/30"
            >
              {MONTHS.map((m) => (
                <option key={m.code} value={m.index}>
                  {m.full}
                </option>
              ))}
            </select>

            <label className="sr-only" htmlFor="period-year-select">
              Reporting Year
            </label>
            <select
              id="period-year-select"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="h-10 rounded-lg border border-[#F0B5CB] bg-white px-2.5 sm:px-3 font-ui text-[13px] font-semibold text-[#2D1A22] tabular-nums transition-colors hover:border-[#C23568] focus:border-[#C23568] focus:outline-none focus:ring-2 focus:ring-[#E0638E]/30"
            >
              {AVAILABLE_YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open Barangay Settings"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#F0B5CB] bg-[#F9D3E2] px-2.5 sm:px-3.5 font-ui text-[13px] font-semibold text-[#7A173D] transition-all hover:bg-[#F4BBD1] whitespace-nowrap"
            >
              <Settings className="h-4 w-4 text-[#C23568]" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          </div>
        </header>

        {/* Subtle Notification Bar */}
        {toast && (
          <div
            role="status"
            className="no-print border-b border-[#851B42] bg-[#5E1230] px-4 py-2.5 font-ui text-[13px] font-semibold text-white sm:px-8"
          >
            {toast}
          </div>
        )}

        {/* Active Workspace Viewport */}
        <main className="flex-1 px-4 py-5 sm:px-8 sm:py-6">
          {/* FULL Major Page Title neatly below the top bar — NEVER truncates on mobile or desktop */}
          <div className="no-print mb-5 flex flex-col gap-3 border-b border-[#F0B8CD] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h1 className="font-major-title text-[22px] leading-[1.2] sm:text-[28px]">
                {activeNav.label}
              </h1>
              <p className="font-subtitle mt-1 text-[14.5px] sm:text-[15.5px]">
                {activeNav.subtitle}
              </p>
            </div>
            {activeTab === 'logbook' && (
              <button
                type="button"
                onClick={handleOpenVideoGuide}
                className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-xl bg-[#C23568] px-4 py-2.5 font-ui text-[13px] font-semibold text-white shadow-[0_4px_14px_rgba(194,53,104,0.28)] transition-all hover:bg-[#A32453] sm:self-center whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Panoorin ang Gabay
              </button>
            )}
          </div>

          {loadingDb ? (
            <div className="card-rose rounded-xl border border-[#F0B8CD] bg-white p-10 text-center font-subtitle text-[15px]">
              Loading Barangay Batong Malake records...
            </div>
          ) : (
            <>
              {activeTab === 'logbook' && (
                <LogbookView
                  records={monthRecords}
                  year={year}
                  monthIndex={monthIndex}
                  duplicatesMap={duplicatesMap}
                  geminiModel={settings.geminiModel}
                  onUpdateRecord={handleUpdateRecord}
                  onDeleteRecord={handleDeleteRecord}
                  onGoToUpload={() => setActiveTab('ocr')}
                  onOpenSettings={() => setSettingsOpen(true)}
                />
              )}

              {activeTab === 'ocr' && (
                <OcrAndDocsView
                  year={year}
                  monthIndex={monthIndex}
                  geminiModel={settings.geminiModel}
                  monthRecords={monthRecords}
                  consolidatedSummary={consolidatedSummary}
                  onRecordsExtracted={handleRecordsExtracted}
                  onGoToLogbook={() => setActiveTab('logbook')}
                />
              )}

              {activeTab === 'monthly-report' && (
                <MonthlyReportView
                  records={monthRecords}
                  year={year}
                  monthIndex={monthIndex}
                  settings={settings}
                  duplicatesMap={duplicatesMap}
                  onOpenBackupTab={() => setActiveTab('drive')}
                />
              )}

              {activeTab === 'consolidated-report' && (
                <ConsolidatedReportView
                  summary={consolidatedSummary}
                  monthIndex={monthIndex}
                  settings={settings}
                  onOpenBackupTab={() => setActiveTab('drive')}
                />
              )}

              {activeTab === 'drive' && (
                <BackupRestoreView
                  year={year}
                  monthIndex={monthIndex}
                  totalRecordCount={allRecords.length}
                  monthRecords={monthRecords}
                  consolidatedSummary={consolidatedSummary}
                  settings={settings}
                  onDownloadExcelCopy={handleDownloadExcelCopy}
                  onBackupRestored={reloadFromDatabase}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Barangay Settings Modal (now includes Excel copy, Save/Open Backup File, and discreet Testing Tools) */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        monthName={MONTHS[monthIndex]?.full ?? 'DECEMBER'}
        year={year}
        monthRecordCount={monthRecords.length}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onDownloadExcelCopy={handleDownloadExcelCopy}
        onSaveBackupFile={handleSaveBackupFile}
        onOpenBackupFile={handleOpenBackupFile}
        onLoadSampleData={handleLoadDec2026Sample}
      />

      {/* Persistent HTML5 Audio Track for the Interactive Video Walkthrough */}
      <audio
        ref={guideAudioRef}
        data-testid="video-guide-audio"
        src={VIDEO_GUIDE_AUDIO_SRC}
        preload="metadata"
        className="hidden"
      />

      {/* Built-in Interactive HTML5 Video Walkthrough */}
      <VideoGuideModal
        open={videoGuideOpen}
        sealDataUrl={settings.sealDataUrl}
        audioRef={guideAudioRef}
        onClose={() => setVideoGuideOpen(false)}
        onGoToUploadForms={() => setActiveTab('ocr')}
      />
    </div>
  );
}
