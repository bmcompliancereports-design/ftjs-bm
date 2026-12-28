import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  TextWrappingType,
  VerticalAlign,
  VerticalMergeType,
  WidthType,
} from 'docx';
import type { BarangaySettings, ConsolidatedSummary, FTJSRecord } from '../types';
import { MONTHS } from './ftjsLogic';

const SOLID_BORDER = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
const OUTER_BORDER = { style: BorderStyle.SINGLE, size: 8, color: '000000' };
const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };

const ALL_SOLID_BORDERS = {
  top: SOLID_BORDER,
  bottom: SOLID_BORDER,
  left: SOLID_BORDER,
  right: SOLID_BORDER,
};

const ALL_NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
};

async function fetchImageUint8Array(src: string): Promise<Uint8Array | null> {
  if (!src) return null;
  try {
    if (src.startsWith('data:')) {
      const base64 = src.split(',')[1];
      if (!base64) return null;
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }
    const res = await fetch(src);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function makeHeaderBannerTable(
  settings: BarangaySettings,
  monthPeriodLine: string,
  sealBytes: Uint8Array | null,
  totalWidthDxa: number,
  isLandscape: boolean
): Table {
  const sideColWidth = isLandscape ? 3300 : 1850;
  const centerColWidth = totalWidthDxa - sideColWidth * 2;
  const sealSize = isLandscape ? 92 : 84;

  const titleLines = [
    settings.reportHeaderLine1,
    settings.reportHeaderLine2,
    settings.barangayName,
    settings.municipalityProvince,
    monthPeriodLine,
  ];

  const sealChildren: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 40, after: 40 },
      children: sealBytes
        ? [
            new ImageRun({
              type: 'png',
              data: sealBytes,
              transformation: { width: sealSize, height: sealSize },
            }),
          ]
        : [],
    }),
  ];

  const titleChildren: Paragraph[] = titleLines.map(
    (line, idx) =>
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: idx === 0 ? 40 : 0, after: idx === titleLines.length - 1 ? 60 : 20, line: 240 },
        children: [
          new TextRun({
            text: line,
            font: 'Arial',
            bold: true,
            size: 24, // 12pt
            color: '000000',
          }),
        ],
      })
  );

  return new Table({
    width: { size: totalWidthDxa, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: {
      ...ALL_NO_BORDERS,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: sideColWidth, type: WidthType.DXA },
            borders: ALL_NO_BORDERS,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 40, left: 80, right: 120 },
            children: sealChildren,
          }),
          new TableCell({
            width: { size: centerColWidth, type: WidthType.DXA },
            borders: ALL_NO_BORDERS,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 40, left: 60, right: 60 },
            children: titleChildren,
          }),
          new TableCell({
            width: { size: sideColWidth, type: WidthType.DXA },
            borders: ALL_NO_BORDERS,
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({ text: '' })],
          }),
        ],
      }),
    ],
  });
}

function makeSignatoryInnerTable(
  settings: BarangaySettings,
  sigBytes: Uint8Array | null,
  totalWidthDxa: number,
  isLandscape: boolean
): Table {
  const leftWidth = isLandscape ? 5400 : 4200;
  const centerWidth = isLandscape ? 6480 : 6200;
  const rightWidth = Math.max(200, totalWidthDxa - leftWidth - centerWidth);

  const notedLabelChildren: (TextRun | ImageRun)[] = [
    new TextRun({ text: 'Noted by:', font: 'Arial', bold: true, size: 22, color: '000000' }),
  ];

  if (settings.showSignature && sigBytes) {
    notedLabelChildren.push(
      new ImageRun({
        type: 'png',
        data: sigBytes,
        transformation: { width: 78, height: 92 },
        floating: {
          horizontalPosition: {
            relative: 'character',
            offset: -450000,
          },
          verticalPosition: {
            relative: 'line',
            offset: -120000,
          },
          wrap: {
            type: TextWrappingType.NONE,
          },
          behindDocument: false,
        },
      })
    );
  }

  const cells: TableCell[] = [
    new TableCell({
      width: { size: leftWidth, type: WidthType.DXA },
      borders: ALL_NO_BORDERS,
      verticalAlign: VerticalAlign.TOP,
      margins: { top: 120, bottom: 100, left: 80, right: 80 },
      children: [
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { after: 360 },
          children: [new TextRun({ text: 'Prepared by:', font: 'Arial', bold: true, size: 22, color: '000000' })],
        }),
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { after: 20 },
          children: [new TextRun({ text: settings.preparedByName, font: 'Arial', bold: true, size: 22, color: '000000' })],
        }),
        new Paragraph({
          alignment: AlignmentType.LEFT,
          children: [new TextRun({ text: settings.preparedByTitle, font: 'Arial', bold: true, size: 22, color: '000000' })],
        }),
      ],
    }),
    new TableCell({
      width: { size: centerWidth, type: WidthType.DXA },
      borders: ALL_NO_BORDERS,
      verticalAlign: VerticalAlign.TOP,
      margins: { top: 120, bottom: 100, left: 80, right: 80 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 360 },
          children: notedLabelChildren,
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 20 },
          children: [new TextRun({ text: settings.notedByName, font: 'Arial', bold: true, size: 22, color: '000000' })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: settings.notedByTitle, font: 'Arial', bold: true, size: 22, color: '000000' })],
        }),
      ],
    }),
  ];

  if (isLandscape) {
    cells.push(
      new TableCell({
        width: { size: rightWidth, type: WidthType.DXA },
        borders: ALL_NO_BORDERS,
        children: [new Paragraph({ text: '' })],
      })
    );
  }

  return new Table({
    width: { size: totalWidthDxa, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: {
      ...ALL_NO_BORDERS,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER,
    },
    rows: [new TableRow({ cantSplit: true, children: cells })],
  });
}

/**
 * Generates exact Long Bond / Folio Landscape (13.0" x 8.5", 0.5" margins)
 * Monthly Report .docx matching the attached Barangay Batong Malake Monthly PDF 100%.
 * Strictly omits internal address & contactInfo fields.
 */
export async function generateMonthlyDocxBlob(
  records: FTJSRecord[],
  monthIndex: number,
  year: number,
  settings: BarangaySettings
): Promise<Blob> {
  const monthInfo = MONTHS[monthIndex] ?? MONTHS[11];
  const [sealBytes, sigBytes] = await Promise.all([
    fetchImageUint8Array(settings.sealDataUrl),
    settings.showSignature ? fetchImageUint8Array(settings.signatureDataUrl) : Promise.resolve(null),
  ]);

  // 13 columns summing to 17280 DXA (12.0 inches printable width inside 0.5" L/R margins)
  const colWidths = [1380, 1850, 1400, 820, 1300, 720, 880, 720, 720, 1720, 1280, 2990, 1500];
  const totalWidth = colWidths.reduce((a, b) => a + b, 0);

  const makeHeaderCell = (
    text: string,
    width: number,
    shadingHex: string,
    options?: {
      colSpan?: number;
      verticalMerge?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType];
      fontSizeHalfPt?: number;
    }
  ): TableCell => {
    const lines = text.split('\n');
    return new TableCell({
      width: { size: width, type: WidthType.DXA },
      columnSpan: options?.colSpan,
      verticalMerge: options?.verticalMerge,
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: shadingHex },
      verticalAlign: VerticalAlign.CENTER,
      borders: ALL_SOLID_BORDERS,
      margins: { top: 70, bottom: 70, left: 50, right: 50 },
      children: lines.map(
        (line) =>
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0, line: 220 },
            children: [
              new TextRun({
                text: line,
                font: 'Arial',
                bold: true,
                size: options?.fontSizeHalfPt ?? 20, // 10pt
                color: '000000',
              }),
            ],
          })
      ),
    });
  };

  const makeDataCell = (
    text: string,
    width: number,
    options?: { bold?: boolean; sizeHalfPt?: number }
  ): TableCell =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      verticalAlign: VerticalAlign.CENTER,
      borders: ALL_SOLID_BORDERS,
      margins: { top: 45, bottom: 45, left: 45, right: 45 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0, line: 210 },
          children: [
            new TextRun({
              text,
              font: 'Arial',
              bold: Boolean(options?.bold),
              size: options?.sizeHalfPt ?? 19, // 9.5pt
              color: '000000',
            }),
          ],
        }),
      ],
    });

  // Row 0: Banner Title + Circular Seal (colSpan=13, repeating header)
  const row0 = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      new TableCell({
        columnSpan: 13,
        width: { size: totalWidth, type: WidthType.DXA },
        borders: ALL_SOLID_BORDERS,
        margins: { top: 80, bottom: 80, left: 80, right: 80 },
        children: [
          makeHeaderBannerTable(
            settings,
            `for the Month of ${monthInfo.full} ${year}`,
            sealBytes,
            totalWidth - 160,
            true
          ),
        ],
      }),
    ],
  });

  // Row 1: Top Header Band (#DEEAF6, AGE col 3 #BDD6EE rowSpan=2)
  const row1 = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeHeaderCell('NAME OF BENEFICIARY/AVAILEE', colWidths[0] + colWidths[1] + colWidths[2], 'DEEAF6', {
        colSpan: 3,
        fontSizeHalfPt: 22,
      }),
      makeHeaderCell('AGE', colWidths[3], 'BDD6EE', {
        verticalMerge: VerticalMergeType.RESTART,
        fontSizeHalfPt: 22,
      }),
      makeHeaderCell('DATE OF BIRTH', colWidths[4] + colWidths[5] + colWidths[6], 'DEEAF6', {
        colSpan: 3,
        fontSizeHalfPt: 22,
      }),
      makeHeaderCell('SEX/\nGENDER', colWidths[7] + colWidths[8], 'DEEAF6', {
        colSpan: 2,
        fontSizeHalfPt: 22,
      }),
      makeHeaderCell(
        'EDUCATIONAL LEVEL (check applicable)',
        colWidths[9] + colWidths[10] + colWidths[11] + colWidths[12],
        'DEEAF6',
        {
          colSpan: 4,
          fontSizeHalfPt: 22,
        }
      ),
    ],
  });

  // Row 2: Sub-Header Band (#FBE4D5, AGE continues vertical merge #BDD6EE)
  const row2 = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeHeaderCell('Last Name', colWidths[0], 'FBE4D5', { fontSizeHalfPt: 19 }),
      makeHeaderCell('First Name', colWidths[1], 'FBE4D5', { fontSizeHalfPt: 19 }),
      makeHeaderCell('Middle Name', colWidths[2], 'FBE4D5', { fontSizeHalfPt: 19 }),
      new TableCell({
        width: { size: colWidths[3], type: WidthType.DXA },
        verticalMerge: VerticalMergeType.CONTINUE,
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'BDD6EE' },
        borders: ALL_SOLID_BORDERS,
        children: [new Paragraph({ text: '' })],
      }),
      makeHeaderCell('Month', colWidths[4], 'FBE4D5', { fontSizeHalfPt: 19 }),
      makeHeaderCell('Date', colWidths[5], 'FBE4D5', { fontSizeHalfPt: 19 }),
      makeHeaderCell('Year', colWidths[6], 'FBE4D5', { fontSizeHalfPt: 19 }),
      makeHeaderCell('M', colWidths[7], 'FBE4D5', { fontSizeHalfPt: 19 }),
      makeHeaderCell('F', colWidths[8], 'FBE4D5', { fontSizeHalfPt: 19 }),
      makeHeaderCell('Elementary/\nHigh School', colWidths[9], 'FBE4D5', { fontSizeHalfPt: 18 }),
      makeHeaderCell('College', colWidths[10], 'FBE4D5', { fontSizeHalfPt: 19 }),
      makeHeaderCell('Course', colWidths[11], 'FBE4D5', { fontSizeHalfPt: 19 }),
      makeHeaderCell('Out of\nSchool\nYouth', colWidths[12], 'FBE4D5', { fontSizeHalfPt: 18 }),
    ],
  });

  // Data Rows
  const dataRows = records.map(
    (r) =>
      new TableRow({
        cantSplit: true,
        children: [
          makeDataCell(r.lastName, colWidths[0]),
          makeDataCell(r.firstName, colWidths[1]),
          makeDataCell(r.middleName, colWidths[2]),
          makeDataCell(r.age !== null ? String(r.age) : '', colWidths[3]),
          makeDataCell(r.dobMonth, colWidths[4]),
          makeDataCell(r.dobDate !== null ? String(r.dobDate) : '', colWidths[5]),
          makeDataCell(r.dobYear !== null ? String(r.dobYear) : '', colWidths[6]),
          makeDataCell(r.sex === 'M' ? '/' : '', colWidths[7]),
          makeDataCell(r.sex === 'F' ? '/' : '', colWidths[8]),
          makeDataCell(r.educationalLevel === 'ELEM_HS' ? '/' : '', colWidths[9]),
          makeDataCell(r.educationalLevel === 'COLLEGE' ? '/' : '', colWidths[10]),
          makeDataCell(r.course, colWidths[11], { bold: true, sizeHalfPt: 17 }), // Bold 8.5pt
          makeDataCell(r.osy, colWidths[12]),
        ],
      })
  );

  // Ending Row: Nothing Follows (keepNext prevents orphaned signatory block)
  const nothingFollowsRow = new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        columnSpan: 13,
        width: { size: totalWidth, type: WidthType.DXA },
        borders: ALL_SOLID_BORDERS,
        margins: { top: 50, bottom: 50, left: 80, right: 80 },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            keepNext: true,
            spacing: { before: 0, after: 0 },
            children: [
              new TextRun({ text: '---------------------- ', font: 'Arial', size: 20, color: '000000' }),
              new TextRun({ text: 'Nothing Follows', font: 'Arial', italics: true, size: 20, color: '000000' }),
              new TextRun({ text: '  -------------------', font: 'Arial', size: 20, color: '000000' }),
            ],
          }),
        ],
      }),
    ],
  });

  // Note Row (keepNext keeps Note glued with Signatory Row)
  const noteRow = new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        columnSpan: 13,
        width: { size: totalWidth, type: WidthType.DXA },
        borders: ALL_SOLID_BORDERS,
        margins: { top: 80, bottom: 100, left: 100, right: 100 },
        children: [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            keepNext: true,
            spacing: { before: 0, after: 0 },
            children: [
              new TextRun({ text: 'Note: ', font: 'Arial', bold: true, size: 21, color: '000000' }),
              new TextRun({ text: settings.noteText, font: 'Arial', size: 21, color: '000000' }),
            ],
          }),
        ],
      }),
    ],
  });

  // Signatory Row (cantSplit prevents dangling partial signatory block)
  const signatoryRow = new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        columnSpan: 13,
        width: { size: totalWidth, type: WidthType.DXA },
        borders: ALL_SOLID_BORDERS,
        margins: { top: 80, bottom: 80, left: 100, right: 100 },
        children: [makeSignatoryInnerTable(settings, sigBytes, totalWidth - 200, true)],
      }),
    ],
  });

  const mainTable = new Table({
    width: { size: totalWidth, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: {
      top: OUTER_BORDER,
      bottom: OUTER_BORDER,
      left: OUTER_BORDER,
      right: OUTER_BORDER,
      insideHorizontal: SOLID_BORDER,
      insideVertical: SOLID_BORDER,
    },
    rows: [row0, row1, row2, ...dataRows, nothingFollowsRow, noteRow, signatoryRow],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              // docx swaps width & height automatically when orientation is LANDSCAPE -> 18720w x 12240h (13in x 8.5in)
              width: 12240,
              height: 18720,
              orientation: PageOrientation.LANDSCAPE,
            },
            margin: {
              top: 720,
              bottom: 720,
              left: 720,
              right: 720,
            },
          },
        },
        children: [mainTable],
      },
    ],
  });

  return Packer.toBlob(doc);
}

/**
 * Generates exact Long Bond / Folio Portrait (8.5" x 13.0", 0.5" margins)
 * Consolidated Report .docx matching the attached Barangay Batong Malake Consolidated PDF 100%.
 */
export async function generateConsolidatedDocxBlob(
  summary: ConsolidatedSummary,
  reportingMonthIndex: number,
  settings: BarangaySettings
): Promise<Blob> {
  const monthInfo = MONTHS[reportingMonthIndex] ?? MONTHS[11];
  const [sealBytes, sigBytes] = await Promise.all([
    fetchImageUint8Array(settings.sealDataUrl),
    settings.showSignature ? fetchImageUint8Array(settings.signatureDataUrl) : Promise.resolve(null),
  ]);

  // 7 columns summing to 10800 DXA (7.5 inches printable width inside 0.5" L/R margins)
  const colWidths = [1050, 3250, 1100, 1100, 1750, 1400, 1150];
  const totalWidth = colWidths.reduce((a, b) => a + b, 0);

  const makeConsHeaderCell = (
    text: string,
    width: number,
    shadingHex: string,
    options?: {
      colSpan?: number;
      verticalMerge?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType];
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    }
  ): TableCell =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      columnSpan: options?.colSpan,
      verticalMerge: options?.verticalMerge,
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: shadingHex },
      verticalAlign: VerticalAlign.CENTER,
      borders: ALL_SOLID_BORDERS,
      margins: { top: 80, bottom: 80, left: 70, right: 70 },
      children: text.split('\n').map(
        (line) =>
          new Paragraph({
            alignment: options?.align ?? AlignmentType.CENTER,
            spacing: { before: 0, after: 0, line: 230 },
            children: [
              new TextRun({
                text: line,
                font: 'Arial Narrow',
                bold: true,
                size: 24, // 12pt
                color: '000000',
              }),
            ],
          })
      ),
    });

  const makeConsBodyCell = (text: string, width: number, bold = false): TableCell =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      verticalAlign: VerticalAlign.CENTER,
      borders: ALL_SOLID_BORDERS,
      margins: { top: 65, bottom: 65, left: 60, right: 60 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [
            new TextRun({
              text,
              font: 'Arial Narrow',
              bold,
              size: 24, // 12pt
              color: '000000',
            }),
          ],
        }),
      ],
    });

  // Row 0: Seal + Centered Title with lowercase "for the month of [MONTH] [YEAR]"
  const row0 = new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        columnSpan: 7,
        width: { size: totalWidth, type: WidthType.DXA },
        borders: ALL_SOLID_BORDERS,
        margins: { top: 100, bottom: 100, left: 80, right: 80 },
        children: [
          makeHeaderBannerTable(
            settings,
            `for the month of ${monthInfo.full} ${summary.year}`,
            sealBytes,
            totalWidth - 160,
            false
          ),
        ],
      }),
    ],
  });

  // Row 1: #DEEAF6 band
  const row1 = new TableRow({
    cantSplit: true,
    children: [
      makeConsHeaderCell('MONTH', colWidths[0], 'DEEAF6', {
        verticalMerge: VerticalMergeType.RESTART,
      }),
      makeConsHeaderCell('NO. OF BENEFICIARIES/ AVAILEES', colWidths[1], 'DEEAF6', {
        verticalMerge: VerticalMergeType.RESTART,
      }),
      makeConsHeaderCell('SEX/GENDER', colWidths[2] + colWidths[3], 'DEEAF6', {
        colSpan: 2,
        align: AlignmentType.LEFT,
      }),
      makeConsHeaderCell('EDUCATIONAL LEVEL', colWidths[4] + colWidths[5] + colWidths[6], 'DEEAF6', {
        colSpan: 3,
        align: AlignmentType.CENTER,
      }),
    ],
  });

  // Row 2: #FBE4D5 sub-header band
  const row2 = new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        width: { size: colWidths[0], type: WidthType.DXA },
        verticalMerge: VerticalMergeType.CONTINUE,
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'DEEAF6' },
        borders: ALL_SOLID_BORDERS,
        children: [new Paragraph({ text: '' })],
      }),
      new TableCell({
        width: { size: colWidths[1], type: WidthType.DXA },
        verticalMerge: VerticalMergeType.CONTINUE,
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'DEEAF6' },
        borders: ALL_SOLID_BORDERS,
        children: [new Paragraph({ text: '' })],
      }),
      makeConsHeaderCell('M', colWidths[2], 'FBE4D5'),
      makeConsHeaderCell('F', colWidths[3], 'FBE4D5'),
      makeConsHeaderCell('Elementary/\nHigh School', colWidths[4], 'FBE4D5'),
      makeConsHeaderCell('College', colWidths[5], 'FBE4D5'),
      makeConsHeaderCell('OSY', colWidths[6], 'FBE4D5'),
    ],
  });

  // 12 Month Rows (JAN - DEC): blank cells for empty months; exact integers including 0 for months with records
  const monthRows = summary.months.map(
    (m) =>
      new TableRow({
        cantSplit: true,
        children: [
          makeConsBodyCell(m.monthCode, colWidths[0], true),
          makeConsBodyCell(m.hasRecords ? String(m.total) : '', colWidths[1], true),
          makeConsBodyCell(m.hasRecords ? String(m.male) : '', colWidths[2], true),
          makeConsBodyCell(m.hasRecords ? String(m.female) : '', colWidths[3], true),
          makeConsBodyCell(m.hasRecords ? String(m.elemHs) : '', colWidths[4], true),
          makeConsBodyCell(m.hasRecords ? String(m.college) : '', colWidths[5], true),
          makeConsBodyCell(m.hasRecords ? String(m.osy) : '', colWidths[6], true),
        ],
      })
  );

  // 1 Blank Spacer Row
  const spacerRow = new TableRow({
    cantSplit: true,
    children: colWidths.map((w) => makeConsBodyCell('', w, false)),
  });

  // TOTAL Row
  const totalRow = new TableRow({
    cantSplit: true,
    children: [
      makeConsBodyCell('TOTAL', colWidths[0], true),
      makeConsBodyCell(String(summary.grandTotal.total), colWidths[1], true),
      makeConsBodyCell(String(summary.grandTotal.male), colWidths[2], true),
      makeConsBodyCell(String(summary.grandTotal.female), colWidths[3], true),
      makeConsBodyCell(String(summary.grandTotal.elemHs), colWidths[4], true),
      makeConsBodyCell(String(summary.grandTotal.college), colWidths[5], true),
      makeConsBodyCell(String(summary.grandTotal.osy), colWidths[6], true),
    ],
  });

  // Single Combined Bottom Row (colSpan=7): Note + Prepared by / Noted by signatories inside one bordered cell
  const bottomCombinedRow = new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        columnSpan: 7,
        width: { size: totalWidth, type: WidthType.DXA },
        borders: ALL_SOLID_BORDERS,
        margins: { top: 140, bottom: 160, left: 120, right: 120 },
        children: [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: 200 },
            children: [
              new TextRun({ text: 'Note: ', font: 'Arial', bold: true, size: 20, color: '000000' }),
              new TextRun({ text: settings.noteText, font: 'Arial', size: 20, color: '000000' }),
            ],
          }),
          makeSignatoryInnerTable(settings, sigBytes, totalWidth - 240, false),
        ],
      }),
    ],
  });

  const table = new Table({
    width: { size: totalWidth, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: {
      top: OUTER_BORDER,
      bottom: OUTER_BORDER,
      left: OUTER_BORDER,
      right: OUTER_BORDER,
      insideHorizontal: SOLID_BORDER,
      insideVertical: SOLID_BORDER,
    },
    rows: [row0, row1, row2, ...monthRows, spacerRow, totalRow, bottomCombinedRow],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 12240,
              height: 18720,
              orientation: PageOrientation.PORTRAIT,
            },
            margin: {
              top: 720,
              bottom: 720,
              left: 720,
              right: 720,
            },
          },
        },
        children: [table],
      },
    ],
  });

  return Packer.toBlob(doc);
}
