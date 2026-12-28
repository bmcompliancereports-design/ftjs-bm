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
    kicker: string;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'logbook',
      kicker: 'RA 11261 · Monthly Registry',
      label: 'FTJS Dashboard',
      subtitle: 'Monthly beneficiary summary, visual breakdown & roster verification',
      icon: ClipboardList,
    },
    {
      id: 'ocr',
      kicker: 'Intake & Filing Desk',
      label: 'Upload Forms',
      subtitle: 'Record applicant form photos, documents & RA 11261 filing guidance',
      icon: Upload,
    },
    {
      id: 'monthly-report',
      kicker: 'Official Submission · Landscape',
      label: 'Monthly Report',
      subtitle: 'Long Bond Landscape · Official DILG/DICT Roster',
      icon: FileSpreadsheet,
    },
    {
      id: 'consolidated-report',
      kicker: 'Annual Summary · Portrait',
      label: 'Consolidated Report',
      subtitle: 'Long Bond Portrait · Annual Summary Report',
      icon: BarChart3,
    },
    {
      id: 'drive',
      kicker: 'Office Archive & Continuity',
      label: 'Backup & Restore',
      subtitle: 'Save portable office backups, restore records & archive DILG/DICT files',
      icon: HardDrive,
    },
  ];

  const activeNav = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  return (
    <div className="relative z-10 flex min-h-screen text-[#2D1A22]">
      {/* Desktop Sidebar (hidden when printing) */}
      <aside className="no-print hidden w-[272px] shrink-0 flex-col border-r border-[#F0B8CD]/80 bg-[#FFF9FB]/95 shadow-[0_6px_24px_rgba(158,31,79,0.09)] lg:flex">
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
            <span className="flex items-baseline gap-1.5">
              <span className="stat-figure text-[22px] text-[#C23568]">
                {consolidatedSummary.grandTotal.total}
              </span>
              <span className="font-ui text-[11px] font-semibold text-[#7A4258]">records</span>
            </span>
          </div>
          <div className="space-y-2 pt-0.5">
            <button
              type="button"
              onClick={handleOpenVideoGuide}
              className="btn btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 font-ui text-[13px] font-semibold"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Panoorin ang Gabay
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="btn btn-secondary flex w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 font-ui text-[13px] font-semibold"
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
                className="btn btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 font-ui text-[13px] font-semibold"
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
                className="btn btn-secondary flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 font-ui text-[13px] font-semibold"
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
        {/* Top Navigation Bar: Frosted blush command bar (.glass-bar) */}
        <header className="no-print glass-bar sticky top-0 z-30 flex min-h-[64px] items-start justify-between gap-2.5 px-4 pt-2.5 pb-2 sm:px-8">
          <div className="flex min-h-[40px] items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="btn inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#F0B5CB] bg-white/90 text-[#6B1235] transition-colors hover:bg-white lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="hidden items-center gap-2.5 lg:flex">
              <span className="font-ui text-[12px] font-bold uppercase tracking-[0.08em] text-[#6B1235]">
                Barangay Batong Malake
              </span>
              <span aria-hidden="true" className="text-[#C23568]">
                ·
              </span>
              <span className="font-subtitle text-[15px] text-[#7A4258]">
                First Time Jobseekers Registry (RA 11261)
              </span>
            </div>
          </div>

          {/* Period Switcher (Month + Year) & Settings trigger, with 'created by G. Studio' cleanly spaced below */}
          <div className="flex flex-col items-end shrink-0">
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="period-month-select">
                Reporting Month
              </label>
              <select
                id="period-month-select"
                value={monthIndex}
                onChange={(e) => setMonthIndex(Number(e.target.value))}
                className="field h-10 rounded-xl border border-[#F0B5CB] bg-white/95 px-2.5 sm:px-3.5 font-ui text-[13px] font-semibold text-[#2D1A22] hover:border-[#C23568]"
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
                className="field h-10 rounded-xl border border-[#F0B5CB] bg-white/95 px-2.5 sm:px-3.5 font-ui text-[13px] font-semibold text-[#2D1A22] tabular-nums hover:border-[#C23568]"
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
                className="btn btn-secondary inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-2.5 sm:px-3.5 font-ui text-[13px] font-semibold whitespace-nowrap"
              >
                <Settings className="h-4 w-4 text-[#C23568]" />
                <span className="hidden sm:inline">Settings</span>
              </button>
            </div>
            <span className="font-subtitle mt-1.5 pr-0.5 text-[12px] leading-none tracking-[0.02em] text-[#7A4258]">
              created by G. Studio
            </span>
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
        <main className="flex-1 px-4 py-5 sm:px-8 sm:py-7">
          {/* Editorial Kicker + FULL Fraunces Major Page Title */}
          <div className="no-print mb-6 flex flex-col gap-3 border-b border-[#F0B8CD]/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div className="kicker mb-1.5">{activeNav.kicker}</div>
              <h1 className="font-major-title text-[25px] sm:text-[32px]">
                {activeNav.label}
              </h1>
              <p className="font-subtitle mt-1.5 text-[15px] sm:text-[16px]">
                {activeNav.subtitle}
              </p>
            </div>
            {activeTab === 'logbook' && (
              <button
                type="button"
                onClick={handleOpenVideoGuide}
                className="btn btn-primary inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-xl px-4.5 py-2.5 font-ui text-[13px] font-semibold sm:self-end whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Panoorin ang Gabay
              </button>
            )}
          </div>

          {loadingDb ? (
            <div className="panel space-y-3 p-8">
              <div className="skeleton h-6 w-56 rounded-md" />
              <div className="skeleton h-4 w-80 max-w-full rounded-md" />
              <p className="font-subtitle pt-1 text-[15px]">
                Loading Barangay Batong Malake records...
              </p>
            </div>
          ) : (
            <div key={activeTab} className="view-enter">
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
            </div>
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
