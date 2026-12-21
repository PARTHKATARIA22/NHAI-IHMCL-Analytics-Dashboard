import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  UploadCloud,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';

interface IngestionSummary {
  batchId: string;
  fileName: string;
  rawTransactionRows: number;
  aggregatedRowCount: number;
  duplicatesMerged: number;
  stretchesUpserted: number;
  plazasUpserted: number;
  vehicleClassesCount: number;
  fareTypesCount: number;
  months: string[];
  totalTxnCount: number;
  totalAmount: number;
  warnings: string[];
}

interface UploadBatchRecord {
  id: string;
  fileName: string;
  rowCount: number;
  activeTxnRows: number;
  status: string;
  uploadedAt: string;
  uploadedBy: {
    id: string;
    email: string | null;
    fullName: string | null;
  };
}

interface ExcelUploadPanelProps {
  isAdmin: boolean;
  onIngestionComplete?: () => void;
}

export function ExcelUploadPanel({
  isAdmin,
  onIngestionComplete,
}: ExcelUploadPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<IngestionSummary | null>(null);

  const [batches, setBatches] = useState<UploadBatchRecord[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [deletingBatchId, setDeletingBatchId] = useState<string | null>(null);

  const loadBatches = useCallback(async () => {
    setLoadingBatches(true);
    try {
      const res = await apiRequest<{ status: string; batches: UploadBatchRecord[] }>(
        '/api/upload/batches'
      );
      setBatches(res.batches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch upload history.');
    } finally {
      setLoadingBatches(false);
    }
  }, []);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  const acceptFile = (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      setError('Please select a valid .xlsx or .xls Excel file.');
      return;
    }
    setError(null);
    setSelectedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    acceptFile(e.dataTransfer.files?.[0]);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setError(null);
    setSummary(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const res = await apiRequest<{
        status: string;
        message: string;
        summary: IngestionSummary;
      }>('/api/upload', {
        method: 'POST',
        body: formData,
      });

      setSummary(res.summary);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      await loadBatches();
      onIngestionComplete?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleRollback = async (batch: UploadBatchRecord) => {
    const confirmed = window.confirm(
      `Rollback and delete batch "${batch.fileName}"? This will remove ${batch.activeTxnRows} transaction row(s) tied to this batch.`
    );
    if (!confirmed) return;

    setDeletingBatchId(batch.id);
    setError(null);
    try {
      await apiRequest(`/api/upload/batches/${batch.id}`, {
        method: 'DELETE',
      });
      await loadBatches();
      onIngestionComplete?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setDeletingBatchId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Drag-and-drop Upload Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Excel Data Ingestion (.xls / .xlsx)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Extracts stretches and plazas from both Sheet 1 and Sheet 2, categorizes{' '}
            <code>ANNUAL</code> fare types as <code>ANNUAL_PASS</code>, merges duplicate
            composite keys by summing counts and amounts, and bulk-upserts into PostgreSQL.
          </p>
        </div>

        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragActive(false);
          }}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition cursor-pointer ${
            dragActive
              ? 'border-indigo-500 bg-indigo-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(e) => acceptFile(e.target.files?.[0])}
          />
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <UploadCloud className="h-6 w-6" />
          </div>
          {selectedFile ? (
            <div className="mt-3">
              <p className="text-sm font-semibold text-slate-900 flex items-center justify-center gap-1.5">
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                {selectedFile.name}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {(selectedFile.size / 1024).toFixed(1)} KB &bull; Click to replace file
              </p>
            </div>
          ) : (
            <div className="mt-3">
              <p className="text-sm font-medium text-slate-800">
                Drop your Excel summary file here, or{' '}
                <span className="text-indigo-600 underline">browse</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports <code>.xlsx</code> and <code>.xls</code> up to 25 MB
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3">
          {selectedFile && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                setSelectedFile(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            disabled={!selectedFile || uploading}
            onClick={() => void handleUpload()}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Ingesting Workbook...
              </>
            ) : (
              <>
                <UploadCloud className="h-4 w-4" />
                Upload &amp; Process
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {summary && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-emerald-950">
                  Ingestion Completed: {summary.fileName}
                </h3>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Batch ID: <code>{summary.batchId}</code>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-white/90 border border-emerald-100 p-3">
                <div className="text-[11px] uppercase text-slate-500">Raw Rows</div>
                <div className="mt-1 text-lg font-bold text-slate-900">
                  {summary.rawTransactionRows.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="rounded-xl bg-white/90 border border-emerald-100 p-3">
                <div className="text-[11px] uppercase text-slate-500">Unique Upserted</div>
                <div className="mt-1 text-lg font-bold text-emerald-700">
                  {summary.aggregatedRowCount.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="rounded-xl bg-white/90 border border-emerald-100 p-3">
                <div className="text-[11px] uppercase text-slate-500">Duplicates Merged</div>
                <div className="mt-1 text-lg font-bold text-indigo-700">
                  {summary.duplicatesMerged.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="rounded-xl bg-white/90 border border-emerald-100 p-3">
                <div className="text-[11px] uppercase text-slate-500">Plazas / Stretches</div>
                <div className="mt-1 text-lg font-bold text-slate-900">
                  {summary.plazasUpserted} / {summary.stretchesUpserted}
                </div>
              </div>
            </div>

            <div className="text-xs text-emerald-900 space-y-1">
              <p>
                <span className="font-semibold">Months:</span>{' '}
                {summary.months.map((m) => m.slice(0, 7)).join(', ')}
              </p>
              <p>
                <span className="font-semibold">Totals Ingested:</span>{' '}
                {summary.totalTxnCount.toLocaleString('en-IN')} txns &bull; ₹
                {summary.totalAmount.toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>

            {summary.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold mb-1">
                  Metadata Normalization Notes ({summary.warnings.length}):
                </p>
                <ul className="list-disc pl-4 space-y-0.5 max-h-32 overflow-y-auto">
                  {summary.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Upload History Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900">Upload History</h3>
          </div>
          <button
            type="button"
            onClick={() => void loadBatches()}
            disabled={loadingBatches}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingBatches ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
            <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">File Name</th>
                <th className="px-5 py-3">Uploaded By</th>
                <th className="px-5 py-3">Uploaded At</th>
                <th className="px-5 py-3 text-right">Unique Rows</th>
                <th className="px-5 py-3 text-right">Active DB Rows</th>
                <th className="px-5 py-3">Status</th>
                {isAdmin && <th className="px-5 py-3 text-right">Rollback</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loadingBatches ? (
                <tr>
                  <td
                    colSpan={isAdmin ? 7 : 6}
                    className="px-5 py-8 text-center text-slate-400"
                  >
                    Loading upload batches...
                  </td>
                </tr>
              ) : batches.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAdmin ? 7 : 6}
                    className="px-5 py-8 text-center text-slate-400"
                  >
                    No Excel uploads recorded yet.
                  </td>
                </tr>
              ) : (
                batches.map((batch) => (
                  <tr key={batch.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span>{batch.fileName}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      <div>{batch.uploadedBy.fullName || '—'}</div>
                      <div className="text-slate-400">{batch.uploadedBy.email}</div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {new Date(batch.uploadedAt).toLocaleString('en-IN')}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700">
                      {batch.rowCount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700">
                      {batch.activeTxnRows.toLocaleString('en-IN')}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          batch.status === 'COMPLETED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {batch.status}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={deletingBatchId === batch.id}
                          onClick={() => void handleRollback(batch)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {deletingBatchId === batch.id ? 'Rolling back...' : 'Rollback'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
