import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  Lock,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import type { DuplicateMatch, FTJSRecord, GeminiModelOption } from '../types';
import {
  MONTHS,
  calculateAgeForReportingMonth,
  toUpperPreserveEnie,
} from '../utils/ftjsLogic';
import { PhotoPreviewDrawer } from './PhotoPreviewDrawer';

interface LogbookViewProps {
  records: FTJSRecord[];
  year: number;
  monthIndex: number;
  duplicatesMap: Map<string, DuplicateMatch>;
  geminiModel: GeminiModelOption;
  onUpdateRecord: (record: FTJSRecord) => void;
  onDeleteRecord: (id: string) => void;
  onGoToUpload: () => void;
  onOpenSettings: () => void;
}

type FilterMode = 'all' | 'unverified' | 'low-confidence' | 'duplicates';

function toTitleCaseMonth(upperMonth: string): string {
  if (!upperMonth) return '';
  return upperMonth.charAt(0).toUpperCase() + upperMonth.slice(1).toLowerCase();
}

export const LogbookView: React.FC<LogbookViewProps> = ({
  records,
  year,
  monthIndex,
  duplicatesMap,
  geminiModel,
  onUpdateRecord,
  onDeleteRecord,
  onGoToUpload,
  onOpenSettings,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditResult, setAuditResult] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  const monthName = MONTHS[monthIndex]?.full ?? 'DECEMBER';
  const monthTitleCase = toTitleCaseMonth(monthName);

  const stats = useMemo(() => {
    let male = 0;
    let female = 0;
    let college = 0;
    let elemHs = 0;
    let osy = 0;
    let verified = 0;
    let needsReview = 0;
    let duplicates = 0;

    for (const r of records) {
      if (r.sex === 'F') female += 1;
      else male += 1;
      if (r.educationalLevel === 'ELEM_HS') elemHs += 1;
      else college += 1;
      if (r.osy === 'YES') osy += 1;
      if (r.verified) verified += 1;
      if (
        r.lowConfidenceFields.length > 0 ||
        (r.overallConfidence !== null && r.overallConfidence < 90)
      ) {
        needsReview += 1;
      }
      if (duplicatesMap.has(r.id)) duplicates += 1;
    }

    return {
      total: records.length,
      male,
      female,
      college,
      elemHs,
      osy,
      verified,
      needsReview,
      duplicates,
    };
  }, [records, duplicatesMap]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toUpperCase();
    return records.filter((r) => {
      if (filterMode === 'unverified' && r.verified) return false;
      if (
        filterMode === 'low-confidence' &&
        r.lowConfidenceFields.length === 0 &&
        !(r.overallConfidence !== null && r.overallConfidence < 90)
      ) {
        return false;
      }
      if (filterMode === 'duplicates' && !duplicatesMap.has(r.id)) return false;

      if (!q) return true;
      const hay = `${r.lastName} ${r.firstName} ${r.middleName} ${r.course} ${r.address} ${r.contactInfo}`.toUpperCase();
      return hay.includes(q);
    });
  }, [records, search, filterMode, duplicatesMap]);

  const selectedIndex = filteredRecords.findIndex((r) => r.id === selectedRecordId);
  const selectedRecord = selectedIndex >= 0 ? filteredRecords[selectedIndex] : null;

  const handleInlinePatch = <K extends keyof FTJSRecord>(
    rec: FTJSRecord,
    key: K,
    value: FTJSRecord[K]
  ) => {
    const next: FTJSRecord = {
      ...rec,
      [key]: value,
      lowConfidenceFields: rec.lowConfidenceFields.filter((f) => f !== key),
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
    onUpdateRecord(next);
  };

  const handleRunComplianceCheck = async () => {
    setAuditOpen(true);
    setAuditLoading(true);
    setAuditError(null);
    setAuditResult(null);
    try {
      const compactRoster = records.map((r, i) => ({
        row: i + 1,
        name: `${r.lastName}, ${r.firstName} ${r.middleName}`.trim(),
        age: r.age,
        dob: `${r.dobMonth} ${r.dobDate ?? ''}, ${r.dobYear ?? ''}`,
        sex: r.sex,
        educ: r.educationalLevel,
        course: r.course,
        osy: r.osy,
        verified: r.verified,
        lowConfidenceFields: r.lowConfidenceFields,
        duplicate: duplicatesMap.get(r.id)?.matchType ?? null,
      }));

      const res = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'audit',
          model: geminiModel,
          contextSummary: JSON.stringify(
            { period: `${monthName} ${year}`, totals: stats, rows: compactRoster },
            null,
            2
          ),
          prompt:
            'Perform a concise pre-submission DILG/DICT quality review of this monthly RA 11261 roster. Flag any missing fields, unusual ages, blank courses, duplicates, unverified rows, or formatting issues, and confirm readiness for submission.',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification check failed.');
      setAuditResult(data.reply);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Unable to complete record verification.');
    } finally {
      setAuditLoading(false);
    }
  };

  // Visual Analytics Calculations
  const verifiedPct = stats.total > 0 ? Math.round((stats.verified / stats.total) * 100) : 0;
  const malePct = stats.total > 0 ? Math.round((stats.male / stats.total) * 100) : 0;
  const femalePct = stats.total > 0 ? Math.round((stats.female / stats.total) * 100) : 0;

  // SVG Donut Geometry (r = 44, circumference = 2 * PI * 44 ≈ 276.46)
  const donutRadius = 44;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const maleDash = stats.total > 0 ? (stats.male / stats.total) * donutCircumference : 0;
  const femaleDash = stats.total > 0 ? (stats.female / stats.total) * donutCircumference : 0;

  const barMax = Math.max(stats.total, 1);
  const educationBars = [
    {
      label: 'College',
      count: stats.college,
      pct: stats.total > 0 ? Math.round((stats.college / stats.total) * 100) : 0,
      widthPct: stats.total > 0 ? Math.round((stats.college / barMax) * 100) : 0,
      color: '#C23568',
    },
    {
      label: 'Elementary / High School',
      count: stats.elemHs,
      pct: stats.total > 0 ? Math.round((stats.elemHs / stats.total) * 100) : 0,
      widthPct: stats.total > 0 ? Math.round((stats.elemHs / barMax) * 100) : 0,
      color: '#6E2448',
    },
    {
      label: 'Out of School Youth',
      count: stats.osy,
      pct: stats.total > 0 ? Math.round((stats.osy / stats.total) * 100) : 0,
      widthPct: stats.total > 0 ? Math.round((stats.osy / barMax) * 100) : 0,
      color: '#C5964E',
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. COMPACT SUMMARY STRIP: Total Availees + Verified Progress Bar */}
      <div className="card-rose rounded-xl border border-[#F0B8CD] bg-white px-5 py-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-12 min-w-[56px] items-center justify-center rounded-xl border border-[#F0B8CD] bg-[#FBDCE8] px-3 font-ui text-[24px] font-bold text-[#6B1235] tabular-nums">
              {stats.total}
            </div>
            <div>
              <div className="font-title text-[15px] leading-snug text-[#2D1A22]">
                Total Availees Recorded
              </div>
              <p className="font-subtitle text-[13.5px]">
                {monthTitleCase} {year} Filing Period
              </p>
            </div>
          </div>

          <div className="flex flex-1 flex-col gap-1.5 sm:max-w-md">
            <div className="flex items-center justify-between font-ui text-[12.5px]">
              <span className="font-semibold text-[#2E7D62] tabular-nums">
                {stats.verified} / {stats.total} Verified
              </span>
              <span className="font-semibold text-[#7A4258] tabular-nums">{verifiedPct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#FBDCE8]">
              <div
                className="h-full rounded-full bg-[#2E7D62] transition-all duration-300"
                style={{ width: `${verifiedPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleRunComplianceCheck}
            disabled={records.length === 0 || auditLoading}
            className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-4 py-2 font-ui text-[13px] font-semibold text-[#7A173D] transition-all hover:bg-[#F4BBD1] disabled:opacity-45 sm:self-center whitespace-nowrap"
          >
            <ShieldCheck className="h-4 w-4 text-[#C23568]" />
            Verify Records
          </button>
        </div>

        {/* Inline Pre-Submission Record Verification Panel */}
        {auditOpen && (
          <div className="mt-4 rounded-xl border border-[#F0B8CD] bg-[#FFF7FA] px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-title text-[15px] text-[#2D1A22]">
                  Pre-Submission Record Check
                </h3>
                <p className="font-subtitle text-[13.5px]">
                  Quality review for {monthTitleCase} {year}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuditOpen(false)}
                className="font-ui text-[12.5px] font-semibold text-[#851B42] hover:text-[#5E1230]"
              >
                Dismiss
              </button>
            </div>
            {auditLoading && (
              <p className="font-subtitle mt-2 text-[14px]">
                Checking {records.length} beneficiary records for DILG/DICT readiness...
              </p>
            )}
            {auditError && (
              <p className="mt-2 font-body text-[14.5px] text-[#B91C3C]">{auditError}</p>
            )}
            {auditResult && (
              <div className="mt-2.5 whitespace-pre-wrap font-body text-[15px] leading-[1.55] text-[#2D1A22]">
                {auditResult}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. COMPACT 2-COLUMN VISUAL ANALYTICS CHARTS (Stacks cleanly on mobile) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Chart 1: Sex Distribution Donut Chart */}
        <div className="card-rose overflow-hidden rounded-xl border border-[#F0B8CD] bg-white">
          <div className="border-b border-[#F0B8CD] bg-[#FBDCE8] px-5 py-2.5">
            <h2 className="font-title text-[14.5px] !text-[#6B1235]">Sex Distribution</h2>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-6 px-5 py-4 sm:justify-between">
            <div className="relative h-28 w-28 shrink-0">
              <svg
                viewBox="0 0 120 120"
                className="h-full w-full -rotate-90"
                role="img"
                aria-label={`Sex distribution: ${stats.male} male (${malePct}%), ${stats.female} female (${femalePct}%)`}
              >
                <circle
                  cx="60"
                  cy="60"
                  r={donutRadius}
                  fill="none"
                  stroke="#FBDCE8"
                  strokeWidth="16"
                />
                {stats.total > 0 && stats.male > 0 && (
                  <circle
                    cx="60"
                    cy="60"
                    r={donutRadius}
                    fill="none"
                    stroke="#C23568"
                    strokeWidth="16"
                    strokeDasharray={`${maleDash} ${donutCircumference}`}
                    strokeDashoffset={0}
                  />
                )}
                {stats.total > 0 && stats.female > 0 && (
                  <circle
                    cx="60"
                    cy="60"
                    r={donutRadius}
                    fill="none"
                    stroke="#F19AB8"
                    strokeWidth="16"
                    strokeDasharray={`${femaleDash} ${donutCircumference}`}
                    strokeDashoffset={-maleDash}
                  />
                )}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-ui text-[22px] font-bold leading-none text-[#5E1230] tabular-nums">
                  {stats.total}
                </span>
                <span className="font-subtitle mt-0.5 text-[11.5px]">Total</span>
              </div>
            </div>

            <div className="flex-1 min-w-[160px] space-y-3">
              <div className="flex items-center justify-between rounded-lg border border-[#F0B8CD]/70 bg-[#FFF7FA] px-3.5 py-2">
                <div className="flex items-center gap-2.5">
                  <span className="h-3 w-3 rounded-full bg-[#C23568]" aria-hidden="true" />
                  <span className="font-ui text-[13px] font-semibold text-[#2D1A22]">Male (M)</span>
                </div>
                <div className="font-ui text-[13.5px] font-bold text-[#5E1230] tabular-nums">
                  {stats.male}{' '}
                  <span className="font-body text-[13.5px] font-normal text-[#7A4258]">
                    ({malePct}%)
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-[#F0B8CD]/70 bg-[#FFF7FA] px-3.5 py-2">
                <div className="flex items-center gap-2.5">
                  <span className="h-3 w-3 rounded-full bg-[#F19AB8]" aria-hidden="true" />
                  <span className="font-ui text-[13px] font-semibold text-[#2D1A22]">
                    Female (F)
                  </span>
                </div>
                <div className="font-ui text-[13.5px] font-bold text-[#5E1235] tabular-nums">
                  {stats.female}{' '}
                  <span className="font-body text-[13.5px] font-normal text-[#7A4258]">
                    ({femalePct}%)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Chart 2: Education & Youth Status Horizontal Bar Chart */}
        <div className="card-rose overflow-hidden rounded-xl border border-[#F0B8CD] bg-white">
          <div className="border-b border-[#F0B8CD] bg-[#FBDCE8] px-5 py-2.5">
            <h2 className="font-title text-[14.5px] !text-[#6B1235]">
              Education &amp; Youth Status
            </h2>
          </div>
          <div className="space-y-3.5 px-5 py-4">
            {educationBars.map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-ui text-[12.5px] font-semibold text-[#2D1A22]">
                    {bar.label}
                  </span>
                  <span className="font-ui text-[13px] font-bold text-[#5E1230] tabular-nums">
                    {bar.count}{' '}
                    <span className="font-body text-[13px] font-normal text-[#7A4258]">
                      ({bar.pct}%)
                    </span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#FBDCE8]/70">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${bar.count > 0 ? Math.max(bar.widthPct, 4) : 0}%`,
                      backgroundColor: bar.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Duplicate Alert Banner */}
      {stats.duplicates > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#B91C3C]/30 bg-[#FDECEF] px-5 py-3 text-[15px] text-[#B91C3C]">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#B91C3C]" />
            <span>
              <strong>{stats.duplicates} record(s)</strong> flagged as possible duplicates before
              DILG/DICT submission.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFilterMode(filterMode === 'duplicates' ? 'all' : 'duplicates')}
            className="font-ui text-[13px] font-semibold text-[#B91C3C] underline hover:text-[#5E1230] whitespace-nowrap"
          >
            {filterMode === 'duplicates' ? 'Show All Rows' : 'Filter Duplicates'}
          </button>
        </div>
      )}

      {/* 3. CLEAN SEARCH BAR & WRAPPING FILTER PILLS (No +Add Row, No CSV/JSON clutter) */}
      <div className="card-rose rounded-xl border border-[#F0B8CD] bg-white px-4 py-3.5 sm:px-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A4258]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, course, or address..."
              aria-label="Search monthly records"
              className="w-full rounded-lg border border-[#F0B8CD] bg-[#FFF7FA] py-2 pl-9 pr-3 font-body text-[15px] text-[#2D1A22] placeholder:text-[#7A4258] transition-colors focus:border-[#C23568] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E0638E]/25"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${stats.total})` },
                { id: 'unverified', label: `Unverified (${stats.total - stats.verified})` },
                { id: 'low-confidence', label: `Needs Review (${stats.needsReview})` },
                { id: 'duplicates', label: `Duplicates (${stats.duplicates})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`rounded-lg border px-3 py-1.5 font-ui text-[12.5px] font-semibold transition-all ${
                  filterMode === tab.id
                    ? 'border-[#C23568] bg-[#C23568] text-white shadow-2xs'
                    : 'border-[#F0B8CD] bg-[#F9D3E2]/70 text-[#7A173D] hover:bg-[#F4BBD1]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4. MAJOR SECTION TITLE DIRECTLY ABOVE MONTHLY AVAILEES TABLE */}
      <div className="pt-1">
        <h2 className="font-major-title text-[17px] leading-snug sm:text-[20px]">
          TOTAL BATONG MALAKE RESIDENTS AVAILED FIRST TIME JOB SEEKERS SERVICE
        </h2>
        <p className="font-subtitle mt-1 text-[14.5px]">
          Monthly Roster for {monthTitleCase} {year} · {stats.total}{' '}
          {stats.total === 1 ? 'Beneficiary' : 'Beneficiaries'}
        </p>
      </div>

      {/* 5. CLEAN SCROLLABLE MONTHLY AVAILEES TABLE */}
      <div className="card-rose overflow-hidden rounded-xl border border-[#F0B8CD] bg-white">
        {records.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <h3 className="font-title text-[18px] text-[#2D1A22]">
              No Records Logged for {monthTitleCase} {year}
            </h3>
            <p className="font-subtitle mt-2 max-w-md text-[14.5px]">
              Upload applicant form photos from the Upload Forms page to automatically populate this
              monthly roster.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onGoToUpload}
                className="inline-flex items-center gap-2 rounded-lg bg-[#C23568] px-5 py-2.5 font-ui text-[13.5px] font-semibold text-white shadow-xs transition-colors hover:bg-[#A32453]"
              >
                <Upload className="h-4 w-4" />
                Go to Upload Forms
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-2 rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-4 py-2.5 font-ui text-[13.5px] font-semibold text-[#7A173D] transition-colors hover:bg-[#F4BBD1]"
              >
                Open Barangay Settings
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1160px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#F0B8CD] bg-[#FBDCE8] font-ui text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#6B1235]">
                  <th className="w-9 px-2 py-3 text-center">#</th>
                  <th className="w-28 px-2 py-3">Last Name</th>
                  <th className="w-44 px-2 py-3">First Name</th>
                  <th className="w-28 px-2 py-3">Middle Name</th>
                  <th className="w-16 px-1.5 py-3 text-center">Age</th>
                  <th className="w-[146px] px-2 py-3">DOB Month</th>
                  <th className="w-14 px-1.5 py-3 text-center">Date</th>
                  <th className="w-[74px] px-1.5 py-3 text-center">Year</th>
                  <th className="w-[62px] px-1.5 py-3 text-center">Sex</th>
                  <th className="w-[110px] px-2 py-3">Educ.</th>
                  <th className="min-w-[190px] px-2 py-3">Course</th>
                  <th className="w-[72px] px-1.5 py-3 text-center">OSY</th>
                  <th className="sticky right-0 w-[108px] bg-[#FBDCE8] px-2.5 py-3 text-right shadow-[-1px_0_0_0_#f0b8cd]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0B8CD]/75 font-body text-[15px]">
                {filteredRecords.map((rec, idx) => {
                  const dup = duplicatesMap.get(rec.id);
                  const low = (field: string) => rec.lowConfidenceFields.includes(field);
                  return (
                    <tr
                      key={rec.id}
                      className={`group transition-colors hover:bg-[#FFF7FA] ${
                        dup ? 'bg-[#FDECEF]/55' : ''
                      }`}
                    >
                      <td className="px-2 py-1.5 text-center font-ui text-[12px] font-semibold text-[#7A4258] tabular-nums">
                        <div className="flex flex-col items-center gap-0.5">
                          <span>{idx + 1}</span>
                          {dup && (
                            <span
                              title={dup.reason}
                              className="rounded bg-[#FDECEF] px-1 font-ui text-[10px] font-bold uppercase text-[#B91C3C]"
                            >
                              DUP
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Last Name */}
                      <td className="p-1">
                        <input
                          type="text"
                          aria-label={`Row ${idx + 1} Last Name`}
                          value={rec.lastName}
                          onChange={(e) => handleInlinePatch(rec, 'lastName', e.target.value)}
                          onBlur={(e) =>
                            handleInlinePatch(rec, 'lastName', toUpperPreserveEnie(e.target.value))
                          }
                          className={`w-full rounded-md border px-2 py-1.5 font-body text-[15px] uppercase text-[#2D1A22] focus:border-[#C23568] focus:outline-none focus:ring-2 focus:ring-[#E0638E]/25 ${
                            low('lastName')
                              ? 'border-[#B8681F] bg-[#FEF5EA]'
                              : 'border-transparent bg-transparent hover:border-[#F0B8CD] focus:bg-white'
                          }`}
                        />
                      </td>

                      {/* First Name */}
                      <td className="p-1">
                        <input
                          type="text"
                          aria-label={`Row ${idx + 1} First Name`}
                          value={rec.firstName}
                          onChange={(e) => handleInlinePatch(rec, 'firstName', e.target.value)}
                          onBlur={(e) =>
                            handleInlinePatch(rec, 'firstName', toUpperPreserveEnie(e.target.value))
                          }
                          className={`w-full rounded-md border px-2 py-1.5 font-body text-[15px] uppercase text-[#2D1A22] focus:border-[#C23568] focus:outline-none focus:ring-2 focus:ring-[#E0638E]/25 ${
                            low('firstName')
                              ? 'border-[#B8681F] bg-[#FEF5EA]'
                              : 'border-transparent bg-transparent hover:border-[#F0B8CD] focus:bg-white'
                          }`}
                        />
                      </td>

                      {/* Middle Name */}
                      <td className="p-1">
                        <input
                          type="text"
                          aria-label={`Row ${idx + 1} Middle Name`}
                          value={rec.middleName}
                          onChange={(e) => handleInlinePatch(rec, 'middleName', e.target.value)}
                          onBlur={(e) =>
                            handleInlinePatch(
                              rec,
                              'middleName',
                              toUpperPreserveEnie(e.target.value)
                            )
                          }
                          placeholder="—"
                          className={`w-full rounded-md border px-2 py-1.5 font-body text-[15px] uppercase text-[#4A2B38] placeholder:text-[#7A4258]/70 focus:border-[#C23568] focus:outline-none focus:ring-2 focus:ring-[#E0638E]/25 ${
                            low('middleName')
                              ? 'border-[#B8681F] bg-[#FEF5EA] text-[#2D1A22]'
                              : 'border-transparent bg-transparent hover:border-[#F0B8CD] focus:bg-white'
                          }`}
                        />
                      </td>

                      {/* Age with auto/manual lock */}
                      <td className="p-1">
                        <div className="flex items-center justify-center gap-0.5">
                          <input
                            type="number"
                            aria-label={`Row ${idx + 1} Age`}
                            value={rec.age ?? ''}
                            disabled={!rec.ageManualOverride}
                            onChange={(e) =>
                              handleInlinePatch(
                                rec,
                                'age',
                                e.target.value ? Number(e.target.value) : null
                              )
                            }
                            className="no-spinner w-10 rounded-md border border-transparent bg-transparent px-1 py-1 text-center font-body text-[15px] text-[#2D1A22] tabular-nums disabled:text-[#4A2B38] hover:border-[#F0B8CD] focus:border-[#C23568] focus:bg-white focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label={`Toggle manual age override for row ${idx + 1}`}
                            title={
                              rec.ageManualOverride
                                ? 'Manual age override active (click for auto-calc)'
                                : 'Auto-calculated from DOB (click to override)'
                            }
                            onClick={() => {
                              const nextManual = !rec.ageManualOverride;
                              onUpdateRecord({
                                ...rec,
                                ageManualOverride: nextManual,
                                age: nextManual
                                  ? rec.age
                                  : calculateAgeForReportingMonth(
                                      rec.dobMonth,
                                      rec.dobDate,
                                      rec.dobYear,
                                      rec.monthIndex,
                                      rec.year
                                    ),
                              });
                            }}
                            className="text-[#7A4258] hover:text-[#C23568]"
                          >
                            {rec.ageManualOverride ? (
                              <Unlock className="h-3 w-3 text-[#B8681F]" />
                            ) : (
                              <Lock className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* DOB Month */}
                      <td className="p-1">
                        <select
                          aria-label={`Row ${idx + 1} DOB Month`}
                          value={rec.dobMonth}
                          onChange={(e) => handleInlinePatch(rec, 'dobMonth', e.target.value)}
                          className={`w-full rounded-md border px-1.5 py-1.5 font-body text-[15px] text-[#2D1A22] focus:border-[#C23568] focus:outline-none focus:ring-2 focus:ring-[#E0638E]/25 ${
                            low('dobMonth')
                              ? 'border-[#B8681F] bg-[#FEF5EA]'
                              : 'border-transparent bg-transparent hover:border-[#F0B8CD] focus:bg-white'
                          }`}
                        >
                          <option value="">--</option>
                          {MONTHS.map((m) => (
                            <option key={m.full} value={m.full}>
                              {m.full}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* DOB Date */}
                      <td className="p-1">
                        <input
                          type="number"
                          aria-label={`Row ${idx + 1} DOB Date`}
                          min={1}
                          max={31}
                          value={rec.dobDate ?? ''}
                          onChange={(e) =>
                            handleInlinePatch(
                              rec,
                              'dobDate',
                              e.target.value ? Number(e.target.value) : null
                            )
                          }
                          className="no-spinner w-full rounded-md border border-transparent bg-transparent px-1 py-1.5 text-center font-body text-[15px] text-[#2D1A22] tabular-nums hover:border-[#F0B8CD] focus:border-[#C23568] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E0638E]/25"
                        />
                      </td>

                      {/* DOB Year */}
                      <td className="p-1">
                        <input
                          type="number"
                          aria-label={`Row ${idx + 1} DOB Year`}
                          min={1950}
                          max={2026}
                          value={rec.dobYear ?? ''}
                          onChange={(e) =>
                            handleInlinePatch(
                              rec,
                              'dobYear',
                              e.target.value ? Number(e.target.value) : null
                            )
                          }
                          className="no-spinner w-full rounded-md border border-transparent bg-transparent px-1 py-1.5 text-center font-body text-[15px] text-[#2D1A22] tabular-nums hover:border-[#F0B8CD] focus:border-[#C23568] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E0638E]/25"
                        />
                      </td>

                      {/* Sex */}
                      <td className="p-1">
                        <select
                          aria-label={`Row ${idx + 1} Sex`}
                          value={rec.sex}
                          onChange={(e) =>
                            handleInlinePatch(rec, 'sex', e.target.value as 'M' | 'F')
                          }
                          className="w-full rounded-md border border-transparent bg-transparent px-1.5 py-1.5 font-body text-[15px] text-[#2D1A22] hover:border-[#F0B8CD] focus:border-[#C23568] focus:bg-white focus:outline-none"
                        >
                          <option value="M">M</option>
                          <option value="F">F</option>
                        </select>
                      </td>

                      {/* Educational Level */}
                      <td className="p-1">
                        <select
                          aria-label={`Row ${idx + 1} Educational Level`}
                          value={rec.educationalLevel}
                          onChange={(e) =>
                            handleInlinePatch(
                              rec,
                              'educationalLevel',
                              e.target.value as 'ELEM_HS' | 'COLLEGE'
                            )
                          }
                          className="w-full rounded-md border border-transparent bg-transparent px-1.5 py-1.5 font-body text-[15px] text-[#2D1A22] hover:border-[#F0B8CD] focus:border-[#C23568] focus:bg-white focus:outline-none"
                        >
                          <option value="COLLEGE">College</option>
                          <option value="ELEM_HS">Elem / HS</option>
                        </select>
                      </td>

                      {/* Course */}
                      <td className="p-1">
                        <input
                          type="text"
                          aria-label={`Row ${idx + 1} Course`}
                          value={rec.course}
                          onChange={(e) => handleInlinePatch(rec, 'course', e.target.value)}
                          onBlur={(e) =>
                            handleInlinePatch(rec, 'course', toUpperPreserveEnie(e.target.value))
                          }
                          placeholder="—"
                          className={`w-full rounded-md border px-2 py-1.5 font-body text-[15px] uppercase text-[#2D1A22] placeholder:text-[#7A4258]/70 focus:border-[#C23568] focus:outline-none focus:ring-2 focus:ring-[#E0638E]/25 ${
                            low('course')
                              ? 'border-[#B8681F] bg-[#FEF5EA]'
                              : 'border-transparent bg-transparent hover:border-[#F0B8CD] focus:bg-white'
                          }`}
                        />
                      </td>

                      {/* OSY */}
                      <td className="p-1">
                        <select
                          aria-label={`Row ${idx + 1} OSY`}
                          value={rec.osy}
                          onChange={(e) =>
                            handleInlinePatch(rec, 'osy', e.target.value as 'YES' | 'NO')
                          }
                          className="w-full rounded-md border border-transparent bg-transparent px-1.5 py-1.5 font-body text-[15px] text-[#4A2B38] hover:border-[#F0B8CD] focus:border-[#C23568] focus:bg-white focus:outline-none"
                        >
                          <option value="NO">NO</option>
                          <option value="YES">YES</option>
                        </select>
                      </td>

                      {/* Row Actions: Verify, View Details/Photo, Delete */}
                      <td className="sticky right-0 bg-white px-2.5 py-1.5 text-right shadow-[-1px_0_0_0_#f0b8cd] group-hover:bg-[#FFF7FA]">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleInlinePatch(rec, 'verified', !rec.verified)}
                            aria-label={`${rec.verified ? 'Unverify' : 'Verify'} ${rec.lastName || `row ${idx + 1}`}`}
                            title={rec.verified ? 'Verified' : 'Mark as verified'}
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                              rec.verified
                                ? 'border-[#2E7D62] bg-[#2E7D62] text-white'
                                : 'border-[#F0B8CD] bg-white text-[#7A4258] hover:border-[#2E7D62] hover:bg-[#EBF7F2] hover:text-[#2E7D62]'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedRecordId(rec.id)}
                            aria-label={`View details and original form photo for ${rec.lastName || `row ${idx + 1}`}`}
                            title="View Details & Original Form Photo"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#F0B8CD] bg-white text-[#7A4258] transition-colors hover:border-[#C23568] hover:bg-[#F9D3E2] hover:text-[#851B42]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteRecord(rec.id)}
                            aria-label={`Delete ${rec.lastName || `row ${idx + 1}`}`}
                            title="Delete row"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#F0B8CD] bg-white text-[#7A4258] transition-colors hover:border-[#B91C3C]/40 hover:bg-[#FDECEF] hover:text-[#B91C3C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filteredRecords.length === 0 && (
                  <tr>
                    <td colSpan={13} className="px-6 py-10 text-center font-subtitle text-[14.5px]">
                      No records match your current search or filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Side-by-Side Original Photo & Verification Drawer */}
      <PhotoPreviewDrawer
        record={selectedRecord}
        recordIndex={selectedIndex}
        totalRecords={filteredRecords.length}
        duplicateMatch={selectedRecord ? duplicatesMap.get(selectedRecord.id) : undefined}
        onClose={() => setSelectedRecordId(null)}
        onUpdate={onUpdateRecord}
        onNavigate={(dir) => {
          if (dir === 'prev' && selectedIndex > 0) {
            setSelectedRecordId(filteredRecords[selectedIndex - 1].id);
          } else if (dir === 'next' && selectedIndex < filteredRecords.length - 1) {
            setSelectedRecordId(filteredRecords[selectedIndex + 1].id);
          }
        }}
      />
    </div>
  );
};
