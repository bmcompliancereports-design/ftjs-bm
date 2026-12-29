import React, { useState } from 'react';
import {
  AlertTriangle,
  FileDown,
  HardDrive,
  Loader2,
  Printer,
} from 'lucide-react';
import type { BarangaySettings, DuplicateMatch, FTJSRecord } from '../types';
import { MONTHS, isMissingReportField } from '../utils/ftjsLogic';
import { generateMonthlyDocxBlob } from '../utils/docxExporter';
import { printWithExactPageSize, triggerBlobDownload } from '../utils/printHelper';

interface MonthlyReportViewProps {
  records: FTJSRecord[];
  year: number;
  monthIndex: number;
  settings: BarangaySettings;
  duplicatesMap: Map<string, DuplicateMatch>;
  onOpenBackupTab: () => void;
}

export const MonthlyReportView: React.FC<MonthlyReportViewProps> = ({
  records,
  year,
  monthIndex,
  settings,
  duplicatesMap,
  onOpenBackupTab,
}) => {
  const [exportingDocx, setExportingDocx] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const monthName = MONTHS[monthIndex]?.full ?? 'DECEMBER';
  const fileName = `FTJS_${monthName}_${year}_Monthly.docx`;
  const duplicateCount = records.filter((r) => duplicatesMap.has(r.id)).length;

  const missingCount = records.filter(isMissingReportField).length;

  const handleDownloadDocx = async () => {
    setExportingDocx(true);
    setStatusMsg(null);
    try {
      const blob = await generateMonthlyDocxBlob(records, monthIndex, year, settings);
      triggerBlobDownload(blob, fileName);
      setStatusMsg(`Downloaded ${fileName}`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to generate DOCX.');
    } finally {
      setExportingDocx(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Screen-only Export Toolbar */}
      <div className="no-print card-rose flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F0B8CD] bg-white px-5 py-4">
        <div>
          <h2 className="font-title text-[18px] text-[#5E1230]">
            Official Monthly Report — {monthName} {year}
          </h2>
          <p className="font-subtitle mt-0.5 text-[14px] text-[#7A4258]">
            Long Bond / Folio Landscape (13.0&quot; × 8.5&quot;, 0.5&quot; margins) · 13 columns ·
            Internal address &amp; contact info automatically excluded
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => printWithExactPageSize('monthly-landscape')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C23568] px-4 py-2 font-ui text-[13.5px] font-semibold text-white transition-colors hover:bg-[#A32453] whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadDocx}
            disabled={exportingDocx}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-[#F9D3E2] px-3.5 py-2 font-ui text-[13.5px] font-semibold text-[#7A173D] transition-colors hover:bg-[#F4BBD1] disabled:opacity-50 whitespace-nowrap"
          >
            {exportingDocx ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5 text-[#7A173D]" />
            )}
            Export .docx
          </button>
          <button
            type="button"
            onClick={onOpenBackupTab}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0B8CD] bg-white px-3.5 py-2 font-ui text-[13.5px] font-semibold text-[#6B1235] transition-colors hover:bg-[#FBDCE8]/60 whitespace-nowrap"
          >
            <HardDrive className="h-3.5 w-3.5 text-[#C23568]" />
            Backup &amp; Archive
          </button>
        </div>
      </div>

      {duplicateCount > 0 && (
        <div className="no-print flex items-center gap-2 rounded-xl border border-[#C97A2B]/35 bg-[#FEF5EA] px-4 py-2.5 font-body text-[15px] text-[#9A5817]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#C97A2B]" />
          <span>
            Warning: {duplicateCount} record(s) in {monthName} {year} are flagged as potential
            duplicates. Review the FTJS Dashboard before DILG/DICT submission.
          </span>
        </div>
      )}

      {missingCount > 0 && (
        <div className="no-print flex items-center gap-2 rounded-xl border border-[#C97A2B]/35 bg-[#FEF5EA] px-4 py-2.5 font-body text-[15px] text-[#9A5817]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#C97A2B]" />
          <span>
            Not ready to submit: {missingCount} record(s) in {monthName} {year} have no Sex or
            Educational Level. Fill them in on the FTJS Dashboard (Needs Review).
          </span>
        </div>
      )}

      {statusMsg && (
        <div className="no-print rounded-lg border border-[#F0B8CD] bg-[#FBDCE8] px-4 py-2.5 font-ui text-[13.5px] font-semibold text-[#6B1235]">
          {statusMsg}
        </div>
      )}

      {/* Exact Long Bond Landscape Paper Preview & Print Sheet */}
      <div className="print-only-container overflow-x-auto pb-6">
        <div
          data-testid="monthly-report-sheet"
          className="official-report-sheet mx-auto bg-white shadow-sm border border-slate-300"
          style={{ width: '100%', maxWidth: '13in', minWidth: '1020px', padding: '0.45in' }}
        >
          <table className="official-report-table">
            <colgroup>
              <col style={{ width: '8.0%' }} />
              <col style={{ width: '10.7%' }} />
              <col style={{ width: '8.1%' }} />
              <col style={{ width: '4.7%' }} />
              <col style={{ width: '8.2%' }} />
              <col style={{ width: '4.2%' }} />
              <col style={{ width: '5.1%' }} />
              <col style={{ width: '4.2%' }} />
              <col style={{ width: '4.2%' }} />
              <col style={{ width: '10.0%' }} />
              <col style={{ width: '7.4%' }} />
              <col style={{ width: '16.6%' }} />
              <col style={{ width: '8.6%' }} />
            </colgroup>

            <thead>
              {/* Row 0: Official Seal + Centered Arial 12pt Bold Title */}
              <tr>
                <th
                  colSpan={13}
                  className="bg-white font-bold"
                  style={{ padding: '10px 14px 12px 14px' }}
                >
                  <div className="relative flex items-center justify-center min-h-[104px]">
                    {settings.sealDataUrl && (
                      <div
                        className="absolute flex items-center justify-center"
                        style={{ left: '20%', top: '50%', transform: 'translateY(-50%)' }}
                      >
                        <img
                          src={settings.sealDataUrl}
                          alt="Official Seal of Barangay Batong Malake"
                          referrerPolicy="no-referrer"
                          style={{ width: '98px', height: '98px', objectFit: 'contain' }}
                        />
                      </div>
                    )}
                    <div
                      className="text-center text-black"
                      style={{ fontSize: '12pt', lineHeight: 1.25, fontWeight: 700 }}
                    >
                      <div>{settings.reportHeaderLine1}</div>
                      <div>{settings.reportHeaderLine2}</div>
                      <div>{settings.barangayName}</div>
                      <div>{settings.municipalityProvince}</div>
                      <div>
                        for the Month of {monthName} {year}
                      </div>
                    </div>
                  </div>
                </th>
              </tr>

              {/* Row 1: Top Header Band (#DEEAF6) + AGE (#BDD6EE rowSpan=2) */}
              <tr>
                <th
                  colSpan={3}
                  style={{
                    backgroundColor: '#DEEAF6',
                    fontSize: '11pt',
                    fontWeight: 700,
                    padding: '10px 6px',
                  }}
                >
                  NAME OF BENEFICIARY/AVAILEE
                </th>
                <th
                  rowSpan={2}
                  style={{
                    backgroundColor: '#BDD6EE',
                    fontSize: '11pt',
                    fontWeight: 700,
                    padding: '10px 4px',
                  }}
                >
                  AGE
                </th>
                <th
                  colSpan={3}
                  style={{
                    backgroundColor: '#DEEAF6',
                    fontSize: '11pt',
                    fontWeight: 700,
                    padding: '10px 6px',
                  }}
                >
                  DATE OF BIRTH
                </th>
                <th
                  colSpan={2}
                  style={{
                    backgroundColor: '#DEEAF6',
                    fontSize: '11pt',
                    fontWeight: 700,
                    padding: '10px 4px',
                    lineHeight: 1.15,
                  }}
                >
                  SEX/
                  <br />
                  GENDER
                </th>
                <th
                  colSpan={4}
                  style={{
                    backgroundColor: '#DEEAF6',
                    fontSize: '11pt',
                    fontWeight: 700,
                    padding: '10px 6px',
                  }}
                >
                  EDUCATIONAL LEVEL (check applicable)
                </th>
              </tr>

              {/* Row 2: Sub-Header Band (#FBE4D5) */}
              <tr>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9.5pt',
                    fontWeight: 700,
                    padding: '7px 4px',
                  }}
                >
                  Last Name
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9.5pt',
                    fontWeight: 700,
                    padding: '7px 4px',
                  }}
                >
                  First Name
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9.5pt',
                    fontWeight: 700,
                    padding: '7px 4px',
                  }}
                >
                  Middle Name
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9.5pt',
                    fontWeight: 700,
                    padding: '7px 4px',
                  }}
                >
                  Month
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9.5pt',
                    fontWeight: 700,
                    padding: '7px 4px',
                  }}
                >
                  Date
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9.5pt',
                    fontWeight: 700,
                    padding: '7px 4px',
                  }}
                >
                  Year
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9.5pt',
                    fontWeight: 700,
                    padding: '7px 4px',
                  }}
                >
                  M
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9.5pt',
                    fontWeight: 700,
                    padding: '7px 4px',
                  }}
                >
                  F
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9pt',
                    fontWeight: 700,
                    padding: '6px 4px',
                    lineHeight: 1.15,
                  }}
                >
                  Elementary/
                  <br />
                  High School
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9.5pt',
                    fontWeight: 700,
                    padding: '7px 4px',
                  }}
                >
                  College
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9.5pt',
                    fontWeight: 700,
                    padding: '7px 4px',
                  }}
                >
                  Course
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '9pt',
                    fontWeight: 700,
                    padding: '5px 4px',
                    lineHeight: 1.12,
                  }}
                >
                  Out of
                  <br />
                  School
                  <br />
                  Youth
                </th>
              </tr>
            </thead>

            <tbody>
              {records.map((r) => (
                <tr key={r.id}>
                  <td
                    className="text-center"
                    style={{ fontSize: '9.5pt', padding: '4px 4px', lineHeight: 1.2 }}
                  >
                    {r.lastName}
                  </td>
                  <td
                    className="text-center"
                    style={{ fontSize: '9.5pt', padding: '4px 4px', lineHeight: 1.2 }}
                  >
                    {r.firstName}
                  </td>
                  <td
                    className="text-center"
                    style={{ fontSize: '9.5pt', padding: '4px 4px', lineHeight: 1.2 }}
                  >
                    {r.middleName}
                  </td>
                  <td
                    className="text-center tabular-nums"
                    style={{ fontSize: '9.5pt', padding: '4px 4px' }}
                  >
                    {r.age ?? ''}
                  </td>
                  <td
                    className="text-center"
                    style={{ fontSize: '9.5pt', padding: '4px 4px' }}
                  >
                    {r.dobMonth}
                  </td>
                  <td
                    className="text-center tabular-nums"
                    style={{ fontSize: '9.5pt', padding: '4px 4px' }}
                  >
                    {r.dobDate ?? ''}
                  </td>
                  <td
                    className="text-center tabular-nums"
                    style={{ fontSize: '9.5pt', padding: '4px 4px' }}
                  >
                    {r.dobYear ?? ''}
                  </td>
                  <td
                    className="text-center"
                    style={{ fontSize: '9.5pt', padding: '4px 4px' }}
                  >
                    {r.sex === 'M' ? '/' : ''}
                  </td>
                  <td
                    className="text-center"
                    style={{ fontSize: '9.5pt', padding: '4px 4px' }}
                  >
                    {r.sex === 'F' ? '/' : ''}
                  </td>
                  <td
                    className="text-center"
                    style={{ fontSize: '9.5pt', padding: '4px 4px' }}
                  >
                    {r.educationalLevel === 'ELEM_HS' ? '/' : ''}
                  </td>
                  <td
                    className="text-center"
                    style={{ fontSize: '9.5pt', padding: '4px 4px' }}
                  >
                    {r.educationalLevel === 'COLLEGE' ? '/' : ''}
                  </td>
                  <td
                    className="text-center"
                    style={{
                      fontSize: '8.5pt',
                      fontWeight: 700,
                      padding: '4px 5px',
                      lineHeight: 1.15,
                    }}
                  >
                    {r.course}
                  </td>
                  <td
                    className="text-center"
                    style={{ fontSize: '9.5pt', padding: '4px 4px' }}
                  >
                    {r.osy}
                  </td>
                </tr>
              ))}

              {/* Ending Row: Nothing Follows */}
              <tr style={{ breakAfter: 'avoid', pageBreakAfter: 'avoid' }}>
                <td
                  colSpan={13}
                  className="text-center"
                  style={{ fontSize: '10pt', padding: '5px 8px' }}
                >
                  ---------------------- <em>Nothing Follows</em>
                  {'  '}-------------------
                </td>
              </tr>

              {/* Note Row */}
              <tr style={{ breakAfter: 'avoid', pageBreakAfter: 'avoid' }}>
                <td
                  colSpan={13}
                  className="text-left"
                  style={{ fontSize: '10.5pt', padding: '7px 10px 10px 10px', lineHeight: 1.3 }}
                >
                  <strong>Note:</strong> {settings.noteText}
                </td>
              </tr>

              {/* Signatory Row (Anti-orphan protected) */}
              <tr className="avoid-orphan-block">
                <td colSpan={13} style={{ padding: '16px 12px 18px 12px' }}>
                  <div className="grid grid-cols-3 items-start" style={{ fontSize: '10.5pt' }}>
                    {/* Left: Prepared by */}
                    <div className="text-left">
                      <div style={{ fontWeight: 700 }}>Prepared by:</div>
                      <div style={{ height: '38px' }} />
                      <div style={{ fontWeight: 700, lineHeight: 1.25 }}>
                        {settings.preparedByName}
                      </div>
                      <div style={{ fontWeight: 700, lineHeight: 1.25 }}>
                        {settings.preparedByTitle}
                      </div>
                    </div>

                    {/* Center: Noted by with transparent e-signature overlay */}
                    <div className="relative text-center">
                      <div style={{ fontWeight: 700 }}>Noted by:</div>
                      {settings.showSignature && settings.signatureDataUrl && (
                        <img
                          src={settings.signatureDataUrl}
                          alt={`Signature of ${settings.notedByName}`}
                          referrerPolicy="no-referrer"
                          className="pointer-events-none select-none"
                          style={{
                            position: 'absolute',
                            left: '50%',
                            top: '-8px',
                            transform: 'translateX(-42%)',
                            height: '100px',
                            width: 'auto',
                            objectFit: 'contain',
                          }}
                        />
                      )}
                      <div style={{ height: '38px' }} />
                      <div style={{ fontWeight: 700, lineHeight: 1.25 }}>
                        {settings.notedByName}
                      </div>
                      <div style={{ fontWeight: 700, lineHeight: 1.25 }}>
                        {settings.notedByTitle}
                      </div>
                    </div>

                    <div />
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
