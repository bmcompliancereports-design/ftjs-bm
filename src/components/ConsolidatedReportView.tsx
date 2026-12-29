import React, { useState } from 'react';
import { AlertTriangle, FileDown, HardDrive, Loader2, Printer } from 'lucide-react';
import type { BarangaySettings, ConsolidatedSummary } from '../types';
import { MONTHS } from '../utils/ftjsLogic';
import { generateConsolidatedDocxBlob } from '../utils/docxExporter';
import { printWithExactPageSize, triggerBlobDownload } from '../utils/printHelper';

interface ConsolidatedReportViewProps {
  summary: ConsolidatedSummary;
  monthIndex: number;
  settings: BarangaySettings;
  onOpenBackupTab: () => void;
}

export const ConsolidatedReportView: React.FC<ConsolidatedReportViewProps> = ({
  summary,
  monthIndex,
  settings,
  onOpenBackupTab,
}) => {
  const [exportingDocx, setExportingDocx] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const monthName = MONTHS[monthIndex]?.full ?? 'DECEMBER';
  const fileName = `FTJS_${monthName}_${summary.year}_Consolidated.docx`;

  const { grandTotal } = summary;
  const missingSex = grandTotal.total - grandTotal.male - grandTotal.female;
  const missingLevel = grandTotal.total - grandTotal.elemHs - grandTotal.college;

  const handleDownloadDocx = async () => {
    setExportingDocx(true);
    setStatusMsg(null);
    try {
      const blob = await generateConsolidatedDocxBlob(summary, monthIndex, settings);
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
            Official Consolidated Report — {summary.year} (as of {monthName})
          </h2>
          <p className="font-subtitle mt-0.5 text-[14px] text-[#7A4258]">
            Long Bond / Folio Portrait (8.5&quot; × 13.0&quot;, 0.5&quot; margins) · Auto-calculated
            from saved monthly records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => printWithExactPageSize('consolidated-portrait')}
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

      {missingSex + missingLevel > 0 && (
        <div className="no-print flex items-center gap-2 rounded-xl border border-[#C97A2B]/35 bg-[#FEF5EA] px-4 py-2.5 font-body text-[15px] text-[#9A5817]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#C97A2B]" />
          <span>
            Not ready to submit: {missingSex} record(s) have no Sex and {missingLevel} have no
            Educational Level, so the columns do not add up to the total. Fill them in on the FTJS
            Dashboard (Needs Review).
          </span>
        </div>
      )}

      {statusMsg && (
        <div className="no-print rounded-lg border border-[#F0B8CD] bg-[#FBDCE8] px-4 py-2.5 font-ui text-[13.5px] font-semibold text-[#6B1235]">
          {statusMsg}
        </div>
      )}

      {/* Exact Long Bond Portrait Paper Preview & Print Sheet */}
      <div className="print-only-container overflow-x-auto pb-6">
        <div
          data-testid="consolidated-report-sheet"
          className="official-consolidated-sheet mx-auto bg-white shadow-sm border border-slate-300"
          style={{ width: '8.5in', minHeight: '13in', padding: '0.5in' }}
        >
          <table className="official-report-table">
            <colgroup>
              <col style={{ width: '9.7%' }} />
              <col style={{ width: '30.1%' }} />
              <col style={{ width: '10.2%' }} />
              <col style={{ width: '10.2%' }} />
              <col style={{ width: '16.2%' }} />
              <col style={{ width: '13.0%' }} />
              <col style={{ width: '10.6%' }} />
            </colgroup>

            <thead>
              {/* Row 0: Seal + Centered Arial 12pt Bold Title with lowercase "for the month of" */}
              <tr>
                <th
                  colSpan={7}
                  className="bg-white"
                  style={{
                    fontFamily: 'Arial, Helvetica, sans-serif',
                    padding: '12px 12px 16px 12px',
                  }}
                >
                  <div className="relative flex items-center justify-center min-h-[112px]">
                    {settings.sealDataUrl && (
                      <div
                        className="absolute flex items-center justify-center"
                        style={{ left: '5%', top: '50%', transform: 'translateY(-50%)' }}
                      >
                        <img
                          src={settings.sealDataUrl}
                          alt="Official Seal of Barangay Batong Malake"
                          referrerPolicy="no-referrer"
                          style={{ width: '104px', height: '104px', objectFit: 'contain' }}
                        />
                      </div>
                    )}
                    <div
                      className="text-center text-black"
                      style={{ fontSize: '12pt', lineHeight: 1.28, fontWeight: 700 }}
                    >
                      <div>{settings.reportHeaderLine1}</div>
                      <div>{settings.reportHeaderLine2}</div>
                      <div>{settings.barangayName}</div>
                      <div>{settings.municipalityProvince}</div>
                      <div>
                        for the month of {monthName} {summary.year}
                      </div>
                    </div>
                  </div>
                </th>
              </tr>

              {/* Row 1: Top Header Band (#DEEAF6, Arial Narrow 12pt Bold) */}
              <tr>
                <th
                  rowSpan={2}
                  style={{
                    backgroundColor: '#DEEAF6',
                    fontSize: '11.5pt',
                    fontWeight: 700,
                    padding: '8px 4px',
                  }}
                >
                  MONTH
                </th>
                <th
                  rowSpan={2}
                  style={{
                    backgroundColor: '#DEEAF6',
                    fontSize: '11.5pt',
                    fontWeight: 700,
                    padding: '8px 6px',
                  }}
                >
                  NO. OF BENEFICIARIES/ AVAILEES
                </th>
                <th
                  colSpan={2}
                  className="text-left"
                  style={{
                    backgroundColor: '#DEEAF6',
                    fontSize: '11.5pt',
                    fontWeight: 700,
                    padding: '6px 8px',
                  }}
                >
                  SEX/GENDER
                </th>
                <th
                  colSpan={3}
                  className="text-center"
                  style={{
                    backgroundColor: '#DEEAF6',
                    fontSize: '11.5pt',
                    fontWeight: 700,
                    padding: '6px 6px',
                  }}
                >
                  EDUCATIONAL LEVEL
                </th>
              </tr>

              {/* Row 2: Sub-Header Band (#FBE4D5, Arial Narrow 12pt Bold) */}
              <tr>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '11.5pt',
                    fontWeight: 700,
                    padding: '8px 4px',
                  }}
                >
                  M
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '11.5pt',
                    fontWeight: 700,
                    padding: '8px 4px',
                  }}
                >
                  F
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '11.5pt',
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
                    fontSize: '11.5pt',
                    fontWeight: 700,
                    padding: '8px 4px',
                  }}
                >
                  College
                </th>
                <th
                  style={{
                    backgroundColor: '#FBE4D5',
                    fontSize: '11.5pt',
                    fontWeight: 700,
                    padding: '8px 4px',
                  }}
                >
                  OSY
                </th>
              </tr>
            </thead>

            <tbody>
              {/* 12 Month Rows JAN to DEC */}
              {summary.months.map((m) => (
                <tr key={m.monthCode}>
                  <td
                    className="text-center font-bold"
                    style={{ fontSize: '11.5pt', padding: '5px 4px' }}
                  >
                    {m.monthCode}
                  </td>
                  <td
                    className="text-center font-bold tabular-nums"
                    style={{ fontSize: '11.5pt', padding: '5px 4px' }}
                  >
                    {m.hasRecords ? m.total : ''}
                  </td>
                  <td
                    className="text-center font-bold tabular-nums"
                    style={{ fontSize: '11.5pt', padding: '5px 4px' }}
                  >
                    {m.hasRecords ? m.male : ''}
                  </td>
                  <td
                    className="text-center font-bold tabular-nums"
                    style={{ fontSize: '11.5pt', padding: '5px 4px' }}
                  >
                    {m.hasRecords ? m.female : ''}
                  </td>
                  <td
                    className="text-center font-bold tabular-nums"
                    style={{ fontSize: '11.5pt', padding: '5px 4px' }}
                  >
                    {m.hasRecords ? m.elemHs : ''}
                  </td>
                  <td
                    className="text-center font-bold tabular-nums"
                    style={{ fontSize: '11.5pt', padding: '5px 4px' }}
                  >
                    {m.hasRecords ? m.college : ''}
                  </td>
                  <td
                    className="text-center font-bold tabular-nums"
                    style={{ fontSize: '11.5pt', padding: '5px 4px' }}
                  >
                    {m.hasRecords ? m.osy : ''}
                  </td>
                </tr>
              ))}

              {/* 1 Blank Spacer Row */}
              <tr>
                <td style={{ height: '26px' }}>&nbsp;</td>
                <td />
                <td />
                <td />
                <td />
                <td />
                <td />
              </tr>

              {/* TOTAL Row */}
              <tr>
                <td
                  className="text-center font-bold"
                  style={{ fontSize: '11.5pt', padding: '6px 4px' }}
                >
                  TOTAL
                </td>
                <td
                  className="text-center font-bold tabular-nums"
                  style={{ fontSize: '11.5pt', padding: '6px 4px' }}
                >
                  {summary.grandTotal.total}
                </td>
                <td
                  className="text-center font-bold tabular-nums"
                  style={{ fontSize: '11.5pt', padding: '6px 4px' }}
                >
                  {summary.grandTotal.male}
                </td>
                <td
                  className="text-center font-bold tabular-nums"
                  style={{ fontSize: '11.5pt', padding: '6px 4px' }}
                >
                  {summary.grandTotal.female}
                </td>
                <td
                  className="text-center font-bold tabular-nums"
                  style={{ fontSize: '11.5pt', padding: '6px 4px' }}
                >
                  {summary.grandTotal.elemHs}
                </td>
                <td
                  className="text-center font-bold tabular-nums"
                  style={{ fontSize: '11.5pt', padding: '6px 4px' }}
                >
                  {summary.grandTotal.college}
                </td>
                <td
                  className="text-center font-bold tabular-nums"
                  style={{ fontSize: '11.5pt', padding: '6px 4px' }}
                >
                  {summary.grandTotal.osy}
                </td>
              </tr>

              {/* Single Combined Bottom Row (Note + Signatories inside ONE bordered cell) */}
              <tr className="avoid-orphan-block">
                <td
                  colSpan={7}
                  style={{
                    fontFamily: 'Arial, Helvetica, sans-serif',
                    padding: '14px 12px 24px 12px',
                  }}
                >
                  <div
                    className="text-left"
                    style={{ fontSize: '9.5pt', lineHeight: 1.35, marginBottom: '20px' }}
                  >
                    <strong>Note:</strong> {settings.noteText}
                  </div>

                  <div className="grid grid-cols-12 items-start" style={{ fontSize: '11pt' }}>
                    {/* Left: Prepared by */}
                    <div className="col-span-6 text-left">
                      <div style={{ fontWeight: 700 }}>Prepared by:</div>
                      <div style={{ height: '38px' }} />
                      <div style={{ fontWeight: 700, lineHeight: 1.25 }}>
                        {settings.preparedByName}
                      </div>
                      <div style={{ fontWeight: 700, lineHeight: 1.25 }}>
                        {settings.preparedByTitle}
                      </div>
                    </div>

                    {/* Right/Center: Noted by with transparent e-signature overlay */}
                    <div className="relative col-span-6 text-center">
                      <div style={{ fontWeight: 700, paddingRight: '26px' }}>Noted by:</div>
                      {settings.showSignature && settings.signatureDataUrl && (
                        <img
                          src={settings.signatureDataUrl}
                          alt={`Signature of ${settings.notedByName}`}
                          referrerPolicy="no-referrer"
                          className="pointer-events-none select-none"
                          style={{
                            position: 'absolute',
                            left: '50%',
                            top: '-18px',
                            transform: 'translateX(-46%)',
                            height: '108px',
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
