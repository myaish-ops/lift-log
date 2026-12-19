// Saving a file the app made (backup, spreadsheet, template).
// On phones it opens the share sheet (Save to Files, AirDrop, Mail…). A plain download link
// in an iPhone Home Screen app opens a preview with no way back to the app.
// Elsewhere it downloads the usual way.

const isTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/**
 * @param {string} name file name
 * @param {Blob} blob contents
 * @returns {Promise<'shared'|'downloaded'|'cancelled'>}
 */
export async function saveFile(name, blob) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (isTouch() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      // Not allowed here (or not supported after all): fall back to a download.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'downloaded';
}

/** The Excel plan template, fetched once and kept, so the share sheet opens straight away on tap. */
let templateBlob = null;
export async function loadTemplate() {
  if (!templateBlob) {
    const res = await fetch('/templates/lift-log-plan-template.xlsx');
    if (!res.ok) throw new Error('The template could not be loaded.');
    templateBlob = new Blob([await res.arrayBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  return templateBlob;
}
