import { ClipboardPaste, FileSpreadsheet, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ParsedDatasetResult, parseDelimitedText } from '../utils/dataParser';

interface PasteDataModalProps {
  isOpen: boolean;
  hasExistingData: boolean;
  onClose: () => void;
  onImportParsed: (result: ParsedDatasetResult, mode: 'replace' | 'new_page') => void;
}

const SAMPLE_PASTE_PLACEHOLDER = `Month,Region,Revenue,Units
2025-01,North,42500,310
2025-01,South,31800,245
2025-02,North,46100,332`;

export function PasteDataModal({
  isOpen,
  hasExistingData,
  onClose,
  onImportParsed,
}: PasteDataModalProps) {
  const [datasetName, setDatasetName] = useState('Pasted dataset');
  const [rawText, setRawText] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'new_page'>('replace');

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  const preview = useMemo<{
    result: ParsedDatasetResult | null;
    error: string | null;
  }>(() => {
    const trimmed = rawText.trim();
    if (!trimmed) return { result: null, error: null };
    try {
      const parsed = parseDelimitedText(trimmed, datasetName);
      return { result: parsed, error: null };
    } catch (err) {
      return {
        result: null,
        error: err instanceof Error ? err.message : 'Could not parse pasted text.',
      };
    }
  }, [rawText, datasetName]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview.result) return;
    onImportParsed(preview.result, hasExistingData ? importMode : 'replace');
    setRawText('');
    setDatasetName('Pasted dataset');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="paste-data-modal-title"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="paste-data-modal-title"
                className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Paste CSV or TSV data
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste comma-separated (CSV) or tab-separated (Excel / Sheets) rows directly.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close paste data dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="paste-dataset-name"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Dataset name
              </label>
              <input
                id="paste-dataset-name"
                type="text"
                value={datasetName}
                onChange={(e) => setDatasetName(e.target.value)}
                placeholder="Pasted dataset"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {hasExistingData && (
              <div>
                <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Import destination
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setImportMode('replace')}
                    aria-pressed={importMode === 'replace'}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      importMode === 'replace'
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    Replace report
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('new_page')}
                    aria-pressed={importMode === 'new_page'}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      importMode === 'new_page'
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    Add as new page
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="paste-raw-csv-textarea"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Raw CSV / TSV data
              </label>
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_PASTE_PLACEHOLDER)}
                className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Insert example
              </button>
            </div>
            <textarea
              id="paste-raw-csv-textarea"
              rows={8}
              autoFocus
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={SAMPLE_PASTE_PLACEHOLDER}
              className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50/70 p-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          {preview.error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {preview.error}
            </div>
          )}

          {preview.result && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Detected {preview.result.columns.length} columns × {preview.result.rows.length.toLocaleString()} rows
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Previewing first {Math.min(3, preview.result.rows.length)} rows
                </span>
              </div>
              <div className="scrollbar-thin overflow-x-auto rounded border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60">
                    <tr>
                      {preview.result.columns.map((col) => (
                        <th key={col.id} className="px-2.5 py-1.5 font-semibold text-slate-700 whitespace-nowrap dark:text-slate-200">
                          {col.name}{' '}
                          <span className="font-normal text-slate-400">({col.type})</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.result.rows.slice(0, 3).map((row, idx) => (
                      <tr key={idx} className="border-b border-slate-100 last:border-b-0 dark:border-slate-800/70">
                        {preview.result!.columns.map((col) => (
                          <td key={col.id} className="px-2.5 py-1 text-slate-600 whitespace-nowrap dark:text-slate-300">
                            {String(row[col.name] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!preview.result}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Load pasted data
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
