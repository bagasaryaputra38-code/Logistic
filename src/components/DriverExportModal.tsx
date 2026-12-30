import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Search, X } from 'lucide-react';
import {
  DRIVER_LOG_EXPORT_COLUMNS,
  DriverLogExportColumnKey,
  exportDriverLogsXlsx,
} from '../services/driverLogService';
import { DriverLogEntry } from '../types/delivery';
import { formatIndonesianShortDate } from '../utils/deliveryCalculations';

type ExportScope = 'filtered' | 'all' | 'date_range' | 'manual';

interface DriverExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  allEntries: DriverLogEntry[];
  filteredEntries: DriverLogEntry[];
  activeFilterDate: string;
  activeSearchTerm: string;
  todayStr: string;
}

const ALL_COLUMN_KEYS: DriverLogExportColumnKey[] = DRIVER_LOG_EXPORT_COLUMNS.map((c) => c.key);
const COMPACT_COLUMN_KEYS: DriverLogExportColumnKey[] = DRIVER_LOG_EXPORT_COLUMNS.filter(
  (c) => c.defaultCompact
).map((c) => c.key);

export const DriverExportModal: React.FC<DriverExportModalProps> = ({
  isOpen,
  onClose,
  allEntries,
  filteredEntries,
  activeFilterDate,
  activeSearchTerm,
  todayStr,
}) => {
  const [scope, setScope] = useState<ExportScope>('filtered');
  const [startDate, setStartDate] = useState<string>(todayStr);
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [manualSearch, setManualSearch] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectedColumns, setSelectedColumns] = useState<Set<DriverLogExportColumnKey>>(
    () => new Set(ALL_COLUMN_KEYS)
  );

  // Initialize sensible defaults every time the modal opens
  useEffect(() => {
    if (!isOpen) return;
    const hasFilter = Boolean(activeFilterDate || activeSearchTerm.trim());
    setScope(hasFilter ? 'filtered' : 'all');

    const sortedDates = allEntries
      .map((e) => e.tanggal)
      .filter(Boolean)
      .sort();
    const minDate = sortedDates[0] || todayStr;
    const maxDate = sortedDates[sortedDates.length - 1] || todayStr;

    setStartDate(activeFilterDate || minDate);
    setEndDate(activeFilterDate || maxDate);
    setManualSearch('');
    setSelectedIds(new Set(filteredEntries.map((e) => e.id)));
    setSelectedColumns(new Set(ALL_COLUMN_KEYS));
  }, [isOpen]);

  // Close modal with Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const dateRangeEntries = useMemo(() => {
    return allEntries.filter((item) => {
      if (startDate && item.tanggal < startDate) return false;
      if (endDate && item.tanggal > endDate) return false;
      return true;
    });
  }, [allEntries, startDate, endDate]);

  const manualVisibleEntries = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    if (!q) return allEntries;
    return allEntries.filter(
      (item) =>
        String(item.no).includes(q) ||
        item.tanggal.includes(q) ||
        item.noMobil.toLowerCase().includes(q) ||
        item.supir.toLowerCase().includes(q) ||
        item.jenisKendaraan.toLowerCase().includes(q) ||
        item.transporter.toLowerCase().includes(q) ||
        item.keterangan.toLowerCase().includes(q)
    );
  }, [allEntries, manualSearch]);

  const targetEntries = useMemo(() => {
    if (scope === 'filtered') return filteredEntries;
    if (scope === 'all') return allEntries;
    if (scope === 'date_range') return dateRangeEntries;
    return allEntries.filter((item) => selectedIds.has(item.id));
  }, [scope, filteredEntries, allEntries, dateRangeEntries, selectedIds]);

  const isDateRangeInvalid = Boolean(scope === 'date_range' && startDate && endDate && startDate > endDate);
  const canExport = targetEntries.length > 0 && selectedColumns.size > 0 && !isDateRangeInvalid;

  if (!isOpen) return null;

  const toggleColumn = (key: DriverLogExportColumnKey) => {
    setSelectedColumns((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleManualRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectVisibleManual = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      manualVisibleEntries.forEach((item) => next.add(item.id));
      return next;
    });
  };

  const handleClearVisibleManual = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      manualVisibleEntries.forEach((item) => next.delete(item.id));
      return next;
    });
  };

  const handleDownload = () => {
    if (!canExport) return;
    const columnKeys = ALL_COLUMN_KEYS.filter((k) => selectedColumns.has(k));

    let fileName = `data_supir_${todayStr}.xlsx`;
    if (scope === 'date_range' && startDate && endDate) {
      fileName =
        startDate === endDate
          ? `data_supir_${startDate}.xlsx`
          : `data_supir_${startDate}_sd_${endDate}.xlsx`;
    } else if (scope === 'filtered' && activeFilterDate) {
      fileName = `data_supir_${activeFilterDate}.xlsx`;
    } else if (scope === 'all') {
      fileName = `data_supir_semua_${todayStr}.xlsx`;
    } else if (scope === 'manual') {
      fileName = `data_supir_pilihan_${todayStr}.xlsx`;
    }

    exportDriverLogsXlsx(targetEntries, { columnKeys, fileName });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="driver-export-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            </div>
            <div className="min-w-0">
              <h3
                id="driver-export-modal-title"
                className="text-base font-bold text-slate-900 truncate"
              >
                Ekspor Data Supir ke Excel
              </h3>
              <p className="text-xs text-slate-500">
                Pilih baris data dan kolom yang ingin diambil ke file Excel (.xlsx).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Step 1: Row Scope Selection */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
              1. Pilih Data Baris
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setScope('filtered')}
                className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                  scope === 'filtered'
                    ? 'border-emerald-500 bg-emerald-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">
                  Data Sesuai Filter Saat Ini
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                  {filteredEntries.length} data
                  {activeFilterDate ? ` · ${formatIndonesianShortDate(activeFilterDate)}` : ''}
                  {activeSearchTerm.trim() ? ` · "${activeSearchTerm.trim()}"` : ''}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setScope('all')}
                className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                  scope === 'all'
                    ? 'border-emerald-500 bg-emerald-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">Semua Data Tersimpan</div>
                <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                  {allEntries.length} data dari seluruh tanggal
                </div>
              </button>

              <button
                type="button"
                onClick={() => setScope('date_range')}
                className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                  scope === 'date_range'
                    ? 'border-emerald-500 bg-emerald-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">Berdasarkan Rentang Tanggal</div>
                <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                  {dateRangeEntries.length} data ditemukan
                </div>
              </button>

              <button
                type="button"
                onClick={() => setScope('manual')}
                className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                  scope === 'manual'
                    ? 'border-emerald-500 bg-emerald-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">Pilih Data Secara Manual</div>
                <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                  {selectedIds.size} data dipilih
                </div>
              </button>
            </div>

            {scope === 'date_range' && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="export-start-date"
                      className="block text-[11px] font-semibold text-slate-700"
                    >
                      Dari Tanggal
                    </label>
                    <input
                      id="export-start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="export-end-date"
                      className="block text-[11px] font-semibold text-slate-700"
                    >
                      Sampai Tanggal
                    </label>
                    <input
                      id="export-end-date"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
                {isDateRangeInvalid && (
                  <p className="text-[11px] font-medium text-red-700">
                    Tanggal awal tidak boleh lebih besar dari tanggal akhir.
                  </p>
                )}
              </div>
            )}

            {scope === 'manual' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 overflow-hidden">
                <div className="p-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[160px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={manualSearch}
                      onChange={(e) => setManualSearch(e.target.value)}
                      placeholder="Cari no mobil, supir, customer, tanggal..."
                      className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSelectVisibleManual}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    Pilih Semua
                  </button>
                  <button
                    type="button"
                    onClick={handleClearVisibleManual}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    Kosongkan
                  </button>
                </div>

                <div className="max-h-48 overflow-y-auto divide-y divide-slate-200">
                  {manualVisibleEntries.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">
                      Tidak ada data yang cocok dengan pencarian.
                    </div>
                  ) : (
                    manualVisibleEntries.map((item) => {
                      const checked = selectedIds.has(item.id);
                      return (
                        <label
                          key={item.id}
                          className={`flex items-center gap-3 px-3 py-2 text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-emerald-50/60' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleManualRow(item.id)}
                            className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                          />
                          <span className="font-mono font-bold tabular-nums text-slate-700 w-7 shrink-0">
                            #{item.no}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 shrink-0">
                            {formatIndonesianShortDate(item.tanggal)}
                          </span>
                          <span className="font-mono font-semibold text-slate-900 shrink-0">
                            {item.noMobil}
                          </span>
                          <span className="text-slate-700 truncate flex-1">
                            {item.supir} · {item.transporter}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Column Selection */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                2. Pilih Kolom Excel ({selectedColumns.size}/{DRIVER_LOG_EXPORT_COLUMNS.length})
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedColumns(new Set(ALL_COLUMN_KEYS))}
                  className="font-medium text-emerald-700 hover:underline cursor-pointer"
                >
                  Pilih Semua
                </button>
                <span className="text-slate-300" aria-hidden="true">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedColumns(new Set(COMPACT_COLUMN_KEYS))}
                  className="font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Ringkas
                </button>
                <span className="text-slate-300" aria-hidden="true">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedColumns(new Set())}
                  className="font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Hapus Semua
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {DRIVER_LOG_EXPORT_COLUMNS.map((col) => {
                const checked = selectedColumns.has(col.key);
                return (
                  <label
                    key={col.key}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer select-none transition-colors ${
                      checked
                        ? 'border-emerald-300 bg-emerald-50/50 text-slate-900 font-medium'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleColumn(col.key)}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                    />
                    <span className="truncate">{col.label}</span>
                  </label>
                );
              })}
            </div>
            {selectedColumns.size === 0 && (
              <p className="text-[11px] font-medium text-red-700">
                Pilih minimal 1 kolom untuk diekspor ke Excel.
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600 tabular-nums">
            Siap diekspor:{' '}
            <strong className="text-slate-900">{targetEntries.length} data</strong>
            {' · '}
            <strong className="text-slate-900">{selectedColumns.size} kolom</strong>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!canExport}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Unduh Excel (.xlsx)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
