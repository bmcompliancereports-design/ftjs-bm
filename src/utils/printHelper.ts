/**
 * Injects dynamic @page size & margin CSS before invoking window.print()
 * so Long Bond / Folio Landscape (13in x 8.5in) and Portrait (8.5in x 13in)
 * print and Save-as-PDF with exact 0.5in margins.
 */
export function printWithExactPageSize(orientation: 'monthly-landscape' | 'consolidated-portrait'): void {
  const styleId = 'ftjs-dynamic-page-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }

  styleEl.textContent =
    orientation === 'monthly-landscape'
      ? `@page { size: 13in 8.5in; margin: 0.5in; }`
      : `@page { size: 8.5in 13in; margin: 0.5in; }`;

  // Give browser 1 frame to apply @page rules
  requestAnimationFrame(() => {
    window.print();
  });
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
