import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clipboard,
  ClipboardCheck,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  ListPlus,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  exportTandaTerimaSjCsv,
  exportTandaTerimaSjXlsx,
  getNextTandaTerimaSjNoForDate,
  normalizeTandaTerimaItems,
  parsePastedSuratJalanText,
} from '../services/tandaTerimaSjService';
import {
  SuratJalanEntry,
  TandaTerimaSjEntry,
  TandaTerimaSjFormState,
  VALIDATION_LIMITS,
} from '../types/delivery';
import {
  formatIndonesianDate,
  formatIndonesianShortDate,
  parseDateParts,
} from '../utils/deliveryCalculations';

interface TandaTerimaSjViewProps {
  entries: TandaTerimaSjEntry[];
  suratJalanEntries: SuratJalanEntry[];
  onSave: (form: TandaTerimaSjFormState, existing?: TandaTerimaSjEntry | null) => Promise<void>;
  onDelete: (entry: TandaTerimaSjEntry) => Promise<void>;
  isLoading: boolean;
}

const DEFAULT_ROW_COUNT = 8;
const DEFAULT_SLOT_COUNT = DEFAULT_ROW_COUNT * 3; // 24 slots

function formatDateObjYYYYMMDD(dt: Date): string {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getLocalDateYYYYMMDD(): string {
  return formatDateObjYYYYMMDD(new Date());
}

function getDefaultTandaTerimaDateYYYYMMDD(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + 1);
  if (dt.getDay() === 6) {
    dt.setDate(dt.getDate() + 2);
  } else if (dt.getDay() === 0) {
    dt.setDate(dt.getDate() + 1);
  }
  return formatDateObjYYYYMMDD(dt);
}

function skipSaturdayToMonday(dateStr: string): { date: string; shiftedFromSaturday: boolean } {
  if (!VALIDATION_LIMITS.DATE_REGEX.test(dateStr)) {
    return { date: dateStr, shiftedFromSaturday: false };
  }
  const dt = parseDateParts(dateStr);
  if (dt.getDay() === 6) {
    dt.setDate(dt.getDate() + 2);
    return { date: formatDateObjYYYYMMDD(dt), shiftedFromSaturday: true };
  }
  return { date: dateStr, shiftedFromSaturday: false };
}

function padSlotsToRows(items: string[], minRows = DEFAULT_ROW_COUNT): string[] {
  const neededRows = Math.max(minRows, Math.ceil(Math.max(items.length, 1) / 3));
  const totalSlots = Math.min(neededRows * 3, VALIDATION_LIMITS.MAX_TANDA_TERIMA_ITEM_COUNT + 3);
  const slots = new Array<string>(totalSlots).fill('');
  for (let i = 0; i < Math.min(items.length, totalSlots); i++) {
    slots[i] = items[i];
  }
  return slots;
}

/**
 * Inline vector recreation of the Argo Manunggal Group header mark
 * matching the official receipt template.
 */
const ArgoManunggalLogo: React.FC = () => (
  <div className="inline-flex items-center gap-1.5 select-none">
    <svg
      viewBox="0 0 64 56"
      className="w-11 h-10 sm:w-12 sm:h-11 shrink-0"
      aria-hidden="true"
    >
      <path
        d="M32 4C22 10 10 21 10 34c0 11 9.5 18 22 18s22-7 22-18C54 21 42 10 32 4Z"
        fill="none"
        stroke="#c8102e"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path
        d="M32 9C24 14 15 23 15 33.5c0 8.5 7.2 14.5 17 14.5s17-6 17-14.5C49 23 40 14 32 9Z"
        fill="none"
        stroke="#c8102e"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M32 14c-6 4.2-12.5 11.2-12.5 19.2 0 6.5 5.4 11 12.5 11s12.5-4.5 12.5-11C44.5 25.2 38 18.2 32 14Z"
        fill="none"
        stroke="#c8102e"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M32 19c-4.3 3.5-8.2 8.7-8.2 14.2 0 4.3 3.5 7.5 8.2 7.5s8.2-3.2 8.2-7.5C40.2 27.7 36.3 22.5 32 19Z"
        fill="#162b5b"
      />
    </svg>
    <div className="text-[10px] sm:text-[11px] leading-[1.12] font-bold tracking-tight text-[#162b5b] text-left">
      <div>ARGO</div>
      <div>MANUNGGAL</div>
      <div>GROUP</div>
    </div>
  </div>
);

export const TandaTerimaSjView: React.FC<TandaTerimaSjViewProps> = ({
  entries,
  suratJalanEntries,
  onSave,
  onDelete,
  isLoading,
}) => {
  const todayStr = getLocalDateYYYYMMDD();
  const defaultFormDateStr = getDefaultTandaTerimaDateYYYYMMDD();

  const [tanggal, setTanggal] = useState<string>(defaultFormDateStr);
  const [dateSkipNote, setDateSkipNote] = useState<string | null>(null);
  const [slots, setSlots] = useState<string[]>(() => new Array<string>(DEFAULT_SLOT_COUNT).fill(''));
  const [yangMenyerahkan, setYangMenyerahkan] = useState<string>('');
  const [security, setSecurity] = useState<string>('');
  const [messengerDriver, setMessengerDriver] = useState<string>('');
  const [yangMenerima, setYangMenerima] = useState<string>('');
  const [catatan, setCatatan] = useState<string>('');

  // Quick paste state
  const [pasteText, setPasteText] = useState<string>('');
  const [deduplicateOnPaste, setDeduplicateOnPaste] = useState<boolean>(true);
  const [applyDateFromPaste, setApplyDateFromPaste] = useState<boolean>(true);
  const [autoFillOnPaste, setAutoFillOnPaste] = useState<boolean>(true);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  // Quick pick from Data Surat Jalan
  const [sjSourceFilter, setSjSourceFilter] = useState<'ALL' | 'BELUM KEMBALI' | 'PROSES' | 'TERKIRIM'>('ALL');

  const [editingEntry, setEditingEntry] = useState<TandaTerimaSjEntry | null>(null);
  const [previewEntry, setPreviewEntry] = useState<TandaTerimaSjEntry | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const slotInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const pasteTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const currentItems = useMemo(() => normalizeTandaTerimaItems(slots), [slots]);

  const parsedPastePreview = useMemo(
    () => parsePastedSuratJalanText(pasteText, { deduplicate: deduplicateOnPaste }),
    [pasteText, deduplicateOnPaste]
  );

  const previewNo = useMemo(() => {
    if (editingEntry && editingEntry.tanggal === tanggal) {
      return editingEntry.no;
    }
    return getNextTandaTerimaSjNoForDate(entries, tanggal);
  }, [entries, tanggal, editingEntry]);

  const countOnSelectedDate = useMemo(
    () => entries.filter((e) => e.tanggal === tanggal).length,
    [entries, tanggal]
  );

  const sjEntriesForSelectedDate = useMemo(() => {
    return suratJalanEntries.filter((sj) => {
      if (sj.tanggal !== tanggal) return false;
      if (sjSourceFilter !== 'ALL' && sj.dokumen !== sjSourceFilter) return false;
      return true;
    });
  }, [suratJalanEntries, tanggal, sjSourceFilter]);

  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return entries.filter((item) => {
      if (filterDate && item.tanggal !== filterDate) {
        return false;
      }
      if (!q) return true;
      return (
        String(item.no).includes(q) ||
        item.tanggal.includes(q) ||
        formatIndonesianDate(item.tanggal).toLowerCase().includes(q) ||
        item.items.some((sj) => sj.toLowerCase().includes(q)) ||
        item.yangMenyerahkan.toLowerCase().includes(q) ||
        item.security.toLowerCase().includes(q) ||
        item.messengerDriver.toLowerCase().includes(q) ||
        item.yangMenerima.toLowerCase().includes(q) ||
        item.catatan.toLowerCase().includes(q)
      );
    });
  }, [entries, searchTerm, filterDate]);

  const activeReceiptData = useMemo(() => {
    if (previewEntry) {
      return {
        no: previewEntry.no,
        tanggal: previewEntry.tanggal,
        items: previewEntry.items,
        yangMenyerahkan: previewEntry.yangMenyerahkan,
        security: previewEntry.security,
        messengerDriver: previewEntry.messengerDriver,
        yangMenerima: previewEntry.yangMenerima,
      };
    }
    return {
      no: previewNo,
      tanggal,
      items: currentItems,
      yangMenyerahkan: yangMenyerahkan.trim(),
      security: security.trim(),
      messengerDriver: messengerDriver.trim(),
      yangMenerima: yangMenerima.trim(),
    };
  }, [
    previewEntry,
    previewNo,
    tanggal,
    currentItems,
    yangMenyerahkan,
    security,
    messengerDriver,
    yangMenerima,
  ]);

  const sheetRowsPerCol = useMemo(
    () => Math.max(DEFAULT_ROW_COUNT, Math.ceil(Math.max(activeReceiptData.items.length, 1) / 3)),
    [activeReceiptData.items.length]
  );

  const formRowsPerCol = useMemo(
    () => Math.max(DEFAULT_ROW_COUNT, Math.ceil(slots.length / 3)),
    [slots.length]
  );

  const applyItemsToForm = (
    incomingItems: string[],
    mode: 'replace' | 'append',
    detectedDate?: string | null
  ) => {
    const cleanIncoming = normalizeTandaTerimaItems(incomingItems);
    if (cleanIncoming.length === 0) {
      setPasteFeedback('Tidak ada nomor Surat Jalan yang terdeteksi dari teks.');
      return;
    }

    setPreviewEntry(null);
    setStatusMsg(null);

    if (applyDateFromPaste && detectedDate && VALIDATION_LIMITS.DATE_REGEX.test(detectedDate)) {
      const normalizedDate = skipSaturdayToMonday(detectedDate);
      setTanggal(normalizedDate.date);
      setDateSkipNote(
        normalizedDate.shiftedFromSaturday
          ? `Hari Sabtu dari teks dilewati, diganti ke ${formatIndonesianDate(normalizedDate.date)}.`
          : null
      );
    }

    if (mode === 'replace') {
      setSlots(padSlotsToRows(cleanIncoming));
      setPasteFeedback(`${cleanIncoming.length} nomor Surat Jalan diterapkan ke formulir.`);
    } else {
      const existing = normalizeTandaTerimaItems(slots);
      const seen = new Set(existing.map((s) => s.toLowerCase()));
      const merged = [...existing];
      let added = 0;
      for (const item of cleanIncoming) {
        if (deduplicateOnPaste && seen.has(item.toLowerCase())) {
          continue;
        }
        if (merged.length >= VALIDATION_LIMITS.MAX_TANDA_TERIMA_ITEM_COUNT) break;
        seen.add(item.toLowerCase());
        merged.push(item);
        added += 1;
      }
      setSlots(padSlotsToRows(merged));
      setPasteFeedback(
        added > 0
          ? `${added} nomor Surat Jalan ditambahkan (Total ${merged.length} item).`
          : 'Semua nomor dari teks sudah ada di daftar.'
      );
    }
  };

  const handlePasteBoxDirectPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!autoFillOnPaste) return;
    const clipboardRaw = e.clipboardData?.getData('text');
    if (!clipboardRaw || !clipboardRaw.trim()) return;

    const currentBoxValue = pasteText;
    const el = e.currentTarget;
    const selStart = el.selectionStart ?? currentBoxValue.length;
    const selEnd = el.selectionEnd ?? currentBoxValue.length;
    const combinedRaw =
      currentBoxValue.slice(0, selStart) + clipboardRaw + currentBoxValue.slice(selEnd);

    const parsed = parsePastedSuratJalanText(combinedRaw, { deduplicate: deduplicateOnPaste });
    if (parsed.items.length > 0) {
      applyItemsToForm(parsed.items, 'replace', parsed.detectedDate);
    }
  };

  const handleReadClipboardButton = async () => {
    setPasteFeedback(null);
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
        pasteTextareaRef.current?.focus();
        setPasteFeedback(
          'Browser tidak mendukung tombol tempel otomatis. Silakan klik kotak teks lalu tekan Ctrl+V.'
        );
        return;
      }
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        pasteTextareaRef.current?.focus();
        setPasteFeedback('Clipboard kosong atau bukan teks.');
        return;
      }
      setPasteText(text);
      const parsed = parsePastedSuratJalanText(text, { deduplicate: deduplicateOnPaste });
      if (parsed.items.length > 0 && autoFillOnPaste) {
        applyItemsToForm(parsed.items, 'replace', parsed.detectedDate);
      } else if (parsed.items.length === 0) {
        setPasteFeedback('Teks ditempel, namun belum ada nomor Surat Jalan yang terdeteksi.');
      }
    } catch {
      pasteTextareaRef.current?.focus();
      setPasteFeedback(
        'Izin clipboard diblokir browser. Klik di kotak "Tempel Teks Langsung" lalu tekan Ctrl+V.'
      );
    }
  };

  const handleSlotChange = (index: number, value: string) => {
    setPreviewEntry(null);
    setSlots((prev) => {
      const next = [...prev];
      next[index] = value.slice(0, VALIDATION_LIMITS.MAX_DO_LENGTH);
      return next;
    });
  };

  const handleSlotPaste = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text');
    if (!pasted) return;
    // If pasted text spans multiple lines, tabs, or semicolons/commas, distribute across slots starting at `index`
    if (/[\r\n\t;,]/.test(pasted)) {
      const parsed = parsePastedSuratJalanText(pasted, { deduplicate: false });
      if (parsed.items.length > 1) {
        e.preventDefault();
        setPreviewEntry(null);
        setSlots((prev) => {
          const neededLen = Math.min(
            Math.max(prev.length, index + parsed.items.length),
            VALIDATION_LIMITS.MAX_TANDA_TERIMA_ITEM_COUNT
          );
          const padded = [...prev];
          while (padded.length < Math.ceil(neededLen / 3) * 3) {
            padded.push('');
          }
          parsed.items.forEach((item, offset) => {
            if (index + offset < padded.length) {
              padded[index + offset] = item;
            }
          });
          return padded;
        });
        setPasteFeedback(
          `${parsed.items.length} item ditempel berurutan mulai dari No. ${index + 1}.`
        );
      }
    }
  };

  const handleSlotKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const nextIdx = index + 1;
      if (nextIdx < slots.length) {
        slotInputRefs.current[nextIdx]?.focus();
      }
    }
  };

  const handleLoadFromSuratJalan = (sourceList: SuratJalanEntry[], mode: 'replace' | 'append') => {
    const doList = sourceList.map((s) => s.noDO).filter(Boolean);
    if (doList.length === 0) {
      setPasteFeedback('Tidak ada Data Surat Jalan yang cocok untuk dimuat.');
      return;
    }
    applyItemsToForm(doList, mode);
  };

  const handleAddMoreRows = () => {
    setSlots((prev) => {
      if (prev.length >= VALIDATION_LIMITS.MAX_TANDA_TERIMA_ITEM_COUNT) return prev;
      return [...prev, '', '', ''];
    });
  };

  const handleCompactAndDeduplicate = () => {
    const seen = new Set<string>();
    const compacted: string[] = [];
    for (const raw of slots) {
      const clean = raw.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      compacted.push(clean);
    }
    setPreviewEntry(null);
    setSlots(padSlotsToRows(compacted));
    setPasteFeedback(`Daftar dirapikan (${compacted.length} nomor unik).`);
  };

  const resetFormFields = () => {
    setSlots(new Array<string>(DEFAULT_SLOT_COUNT).fill(''));
    setPasteText('');
    setPasteFeedback(null);
    setCatatan('');
    setEditingEntry(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setPreviewEntry(null);

    if (!VALIDATION_LIMITS.DATE_REGEX.test(tanggal)) {
      setStatusMsg({ type: 'err', text: 'Format Hari/Tanggal tidak valid.' });
      return;
    }

    const validItems = normalizeTandaTerimaItems(slots);
    if (validItems.length === 0) {
      setStatusMsg({
        type: 'err',
        text: 'Masukkan minimal 1 nomor Surat Jalan (ketik atau tempel teks terlebih dahulu).',
      });
      pasteTextareaRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      await onSave(
        {
          tanggal,
          items: validItems,
          yangMenyerahkan: yangMenyerahkan.trim(),
          security: security.trim(),
          messengerDriver: messengerDriver.trim(),
          yangMenerima: yangMenerima.trim(),
          catatan: catatan.trim(),
        },
        editingEntry
      );
      setStatusMsg({
        type: 'ok',
        text: editingEntry
          ? `Surat Tanda Terima #${editingEntry.no} (${validItems.length} SJ) diperbarui.`
          : `Surat Tanda Terima #${previewNo} (${validItems.length} SJ) berhasil disimpan.`,
      });
      resetFormFields();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan Surat Tanda Terima.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartEdit = (entry: TandaTerimaSjEntry) => {
    setPreviewEntry(null);
    setEditingEntry(entry);
    setTanggal(entry.tanggal);
    setSlots(padSlotsToRows(entry.items));
    setYangMenyerahkan(entry.yangMenyerahkan || '');
    setSecurity(entry.security || '');
    setMessengerDriver(entry.messengerDriver || '');
    setYangMenerima(entry.yangMenerima || '');
    setCatatan(entry.catatan || '');
    setPasteText(entry.items.join('\n'));
    setPasteFeedback(null);
    setStatusMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingEntry(null);
    setTanggal(defaultFormDateStr);
    setDateSkipNote(null);
    setYangMenyerahkan('');
    setSecurity('');
    setMessengerDriver('');
    setYangMenerima('');
    resetFormFields();
    setStatusMsg(null);
  };

  const handlePrintCurrent = () => {
    window.print();
  };

  const handlePrintEntry = (entry: TandaTerimaSjEntry) => {
    setPreviewEntry(entry);
    setTimeout(() => {
      window.print();
    }, 90);
  };

  const handleCopyItems = async (itemsToCopy: string[], keyId: string) => {
    if (itemsToCopy.length === 0) return;
    try {
      await navigator.clipboard.writeText(itemsToCopy.join('\n'));
      setCopiedId(keyId);
      setTimeout(() => {
        setCopiedId((curr) => (curr === keyId ? null : curr));
      }, 2000);
    } catch {
      // Fallback ignored if clipboard denied
    }
  };

  return (
    <div className="space-y-6 print:space-y-0">
      {/* Top Header Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span>Tanda Terima Surat Jalan Warehouse</span>
            <span aria-hidden="true">·</span>
            <span>Total Arsip: {entries.length}</span>
            <span aria-hidden="true">·</span>
            <span>
              Tanggal {formatIndonesianShortDate(tanggal)}: {countOnSelectedDate} lembar
            </span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Surat Tanda Terima Surat Jalan
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-3 px-4 py-2 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">
              <div>No Lembar ({formatIndonesianShortDate(tanggal)})</div>
              <div className="text-[11px] text-slate-400">Otomatis per tanggal</div>
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-blue-700">
              #{previewNo}
            </div>
          </div>
        </div>
      </div>

      {/* Main Split: Quick Input & Paste Panel + Official A4 Form Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start print:block print:space-y-0">
        {/* Left: Input & Direct Paste Panel */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <ClipboardCheck className="w-4 h-4 text-blue-700 shrink-0" />
              <h3 className="text-base font-semibold text-slate-900">
                {editingEntry
                  ? `Edit Tanda Terima #${editingEntry.no} (${formatIndonesianShortDate(editingEntry.tanggal)})`
                  : 'Input & Paste Cepat Surat Jalan'}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {currentItems.length > 0 && (
                <button
                  type="button"
                  onClick={resetFormFields}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Kosongkan
                </button>
              )}
              {editingEntry && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Batal Edit
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-5">
            {/* Tanggal & Jumlah SJ Summary */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div className="space-y-1.5">
                  <label
                    htmlFor="ttsj-tanggal"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Hari, Tanggal
                  </label>
                  <input
                    id="ttsj-tanggal"
                    type="date"
                    required
                    value={tanggal}
                    onChange={(e) => {
                      setPreviewEntry(null);
                      const next = skipSaturdayToMonday(e.target.value);
                      setTanggal(next.date);
                      setDateSkipNote(
                        next.shiftedFromSaturday
                          ? `Hari Sabtu dilewati, otomatis diganti ke ${formatIndonesianDate(next.date)}.`
                          : null
                      );
                    }}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="h-10 px-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-600 truncate">
                    {formatIndonesianDate(tanggal)}
                  </span>
                  <span className="font-bold font-mono tabular-nums text-blue-700 shrink-0 ml-2">
                    {currentItems.length} SJ
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                {dateSkipNote || 'Otomatis H+1 dari hari ini · Hari Sabtu dilewati dan diganti ke hari Senin.'}
              </p>
            </div>

            {/* FITUR PASTE TEKS LANGSUNG */}
            <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-700 shrink-0" />
                  <label
                    htmlFor="ttsj-paste-box"
                    className="text-xs font-bold text-slate-900 uppercase tracking-wide"
                  >
                    Paste Teks Langsung
                  </label>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleReadClipboardButton}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Clipboard className="w-3.5 h-3.5" />
                    Tempel Clipboard
                  </button>
                  {pasteText && (
                    <button
                      type="button"
                      onClick={() => {
                        setPasteText('');
                        setPasteFeedback(null);
                      }}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Bersihkan
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-slate-600 leading-relaxed">
                Tempel daftar nomor Surat Jalan langsung dari WhatsApp, Excel, Google Sheets, atau
                teks catatan (otomatis mengenali baris baru, koma, titik koma, nomor urut, &amp;
                kolom tabel).
              </p>

              <textarea
                ref={pasteTextareaRef}
                id="ttsj-paste-box"
                rows={4}
                value={pasteText}
                onChange={(e) => {
                  setPasteText(e.target.value);
                  setPasteFeedback(null);
                }}
                onPaste={handlePasteBoxDirectPaste}
                placeholder={`Contoh tempel langsung:\n4610012345\n4610012346\n4610012347\natau copy langsung beberapa baris dari Excel / WhatsApp`}
                className="w-full px-3 py-2.5 rounded-lg border border-blue-200 bg-white text-xs sm:text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none resize-y"
              />

              {/* Options */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoFillOnPaste}
                    onChange={(e) => setAutoFillOnPaste(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>Otomatis isi form saat paste</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={deduplicateOnPaste}
                    onChange={(e) => setDeduplicateOnPaste(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>Hapus duplikat otomatis</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={applyDateFromPaste}
                    onChange={(e) => setApplyDateFromPaste(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>Deteksi tanggal otomatis</span>
                </label>
              </div>

              {/* Parsed Detection Strip & Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="text-xs font-medium text-slate-700 tabular-nums">
                  {parsedPastePreview.items.length > 0 ? (
                    <span>
                      Terdeteksi{' '}
                      <strong className="text-blue-800">
                        {parsedPastePreview.items.length} SJ
                      </strong>
                      {parsedPastePreview.duplicateCount > 0 && (
                        <span className="text-slate-500">
                          {' '}
                          ({parsedPastePreview.duplicateCount} duplikat disaring)
                        </span>
                      )}
                      {parsedPastePreview.detectedDate && (
                        <span className="text-emerald-700">
                          {' '}
                          · Tanggal: {formatIndonesianShortDate(parsedPastePreview.detectedDate)}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-slate-500">
                      Menunggu teks nomor Surat Jalan...
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={parsedPastePreview.items.length === 0}
                    onClick={() =>
                      applyItemsToForm(
                        parsedPastePreview.items,
                        'append',
                        parsedPastePreview.detectedDate
                      )
                    }
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-blue-300 bg-white text-blue-800 text-xs font-semibold hover:bg-blue-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambahkan
                  </button>
                  <button
                    type="button"
                    disabled={parsedPastePreview.items.length === 0}
                    onClick={() =>
                      applyItemsToForm(
                        parsedPastePreview.items,
                        'replace',
                        parsedPastePreview.detectedDate
                      )
                    }
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    Isi / Ganti Form ({parsedPastePreview.items.length})
                  </button>
                </div>
              </div>

              {pasteFeedback && (
                <div className="text-[11px] font-medium text-blue-900 bg-white border border-blue-200 rounded-lg px-2.5 py-1.5">
                  {pasteFeedback}
                </div>
              )}
            </div>

            {/* Quick Pull from Recorded Data Surat Jalan */}
            {suratJalanEntries.length > 0 && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <ListPlus className="w-4 h-4 text-slate-600" />
                    <span>Ambil Cepat dari Data Surat Jalan</span>
                  </div>
                  <select
                    aria-label="Filter status Data Surat Jalan"
                    value={sjSourceFilter}
                    onChange={(e) =>
                      setSjSourceFilter(
                        e.target.value as 'ALL' | 'BELUM KEMBALI' | 'PROSES' | 'TERKIRIM'
                      )
                    }
                    className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="BELUM KEMBALI">BELUM KEMBALI</option>
                    <option value="PROSES">PROSES</option>
                    <option value="TERKIRIM">TERKIRIM</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-600 tabular-nums">
                    Tersedia {sjEntriesForSelectedDate.length} SJ pada{' '}
                    {formatIndonesianShortDate(tanggal)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={sjEntriesForSelectedDate.length === 0}
                      onClick={() => handleLoadFromSuratJalan(sjEntriesForSelectedDate, 'append')}
                      className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      + Tambah SJ Tanggal Ini
                    </button>
                    <button
                      type="button"
                      disabled={sjEntriesForSelectedDate.length === 0}
                      onClick={() => handleLoadFromSuratJalan(sjEntriesForSelectedDate, 'replace')}
                      className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 hover:bg-slate-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      Muat Semua ({sjEntriesForSelectedDate.length})
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 3-Column Interactive Grid Input matching Form Layout */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-slate-800">
                    Daftar Surat Jalan (3 Kolom × {formRowsPerCol} Baris)
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Tekan Enter untuk pindah sel, atau tempel banyak baris langsung di sel mana
                    saja.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCompactAndDeduplicate}
                    className="h-7 px-2.5 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Rapikan &amp; Hapus Duplikat
                  </button>
                  <button
                    type="button"
                    onClick={handleAddMoreRows}
                    className="h-7 px-2.5 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    + 3 Baris
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {[0, 1, 2].map((colIdx) => (
                  <div
                    key={colIdx}
                    className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50/40"
                  >
                    <div className="grid grid-cols-[34px_1fr] bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-700">
                      <div className="py-1.5 text-center border-r border-slate-200">No</div>
                      <div className="py-1.5 px-2 text-center truncate">Surat Jalan</div>
                    </div>
                    <div className="divide-y divide-slate-200">
                      {Array.from({ length: formRowsPerCol }).map((_, rowIdx) => {
                        const slotIdx = colIdx * formRowsPerCol + rowIdx;
                        const val = slots[slotIdx] ?? '';
                        return (
                          <div key={slotIdx} className="grid grid-cols-[34px_1fr] bg-white">
                            <div className="flex items-center justify-center text-[11px] font-mono tabular-nums text-slate-500 border-r border-slate-200 bg-slate-50/70">
                              {slotIdx + 1}
                            </div>
                            <input
                              ref={(el) => {
                                slotInputRefs.current[slotIdx] = el;
                              }}
                              aria-label={`Surat Jalan nomor ${slotIdx + 1}`}
                              type="text"
                              value={val}
                              maxLength={VALIDATION_LIMITS.MAX_DO_LENGTH}
                              placeholder="-"
                              onChange={(e) => handleSlotChange(slotIdx, e.target.value)}
                              onPaste={(e) => handleSlotPaste(slotIdx, e)}
                              onKeyDown={(e) => handleSlotKeyDown(slotIdx, e)}
                              className="w-full h-8 px-2 text-center text-xs font-mono text-slate-900 placeholder:text-slate-300 focus:bg-blue-50/40 focus:outline-none"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Optional Signatories & Internal Note */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <p className="text-xs font-semibold text-slate-700">
                Nama Penandatangan (Opsional — kosongkan untuk tanda tangan basah)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="ttsj-menyerahkan"
                    className="block text-[11px] font-medium text-slate-500"
                  >
                    Yang menyerahkan
                  </label>
                  <input
                    id="ttsj-menyerahkan"
                    type="text"
                    maxLength={VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH}
                    placeholder="Opsional"
                    value={yangMenyerahkan}
                    onChange={(e) => {
                      setPreviewEntry(null);
                      setYangMenyerahkan(e.target.value);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="ttsj-security"
                    className="block text-[11px] font-medium text-slate-500"
                  >
                    Security
                  </label>
                  <input
                    id="ttsj-security"
                    type="text"
                    maxLength={VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH}
                    placeholder="Opsional"
                    value={security}
                    onChange={(e) => {
                      setPreviewEntry(null);
                      setSecurity(e.target.value);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="ttsj-messenger"
                    className="block text-[11px] font-medium text-slate-500"
                  >
                    Messenger/Driver
                  </label>
                  <input
                    id="ttsj-messenger"
                    type="text"
                    maxLength={VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH}
                    placeholder="Opsional"
                    value={messengerDriver}
                    onChange={(e) => {
                      setPreviewEntry(null);
                      setMessengerDriver(e.target.value);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="ttsj-menerima"
                    className="block text-[11px] font-medium text-slate-500"
                  >
                    Yang menerima
                  </label>
                  <input
                    id="ttsj-menerima"
                    type="text"
                    maxLength={VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH}
                    placeholder="Opsional"
                    value={yangMenerima}
                    onChange={(e) => {
                      setPreviewEntry(null);
                      setYangMenerima(e.target.value);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ttsj-catatan"
                  className="block text-[11px] font-medium text-slate-500"
                >
                  Catatan Internal Arsip (Opsional — tidak dicetak pada surat)
                </label>
                <input
                  id="ttsj-catatan"
                  type="text"
                  maxLength={VALIDATION_LIMITS.MAX_KETERANGAN_LENGTH}
                  placeholder="Contoh: Batch shift pagi / transportir SR & NJ"
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            {statusMsg && (
              <div
                className={`rounded-lg px-3.5 py-2.5 text-xs font-medium flex items-center gap-2 border ${
                  statusMsg.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {statusMsg.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{statusMsg.text}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              {editingEntry && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="h-11 px-4 border border-slate-200 bg-white text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Batal
                </button>
              )}
              <button
                type="button"
                onClick={handlePrintCurrent}
                className="h-11 inline-flex items-center justify-center gap-2 px-4 border border-slate-300 bg-white text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                Cetak Form
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="h-11 inline-flex items-center justify-center gap-2 px-5 bg-blue-700 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isSubmitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {isSubmitting
                  ? 'Menyimpan...'
                  : editingEntry
                    ? 'Perbarui Tanda Terima'
                    : `Simpan Tanda Terima (#${previewNo})`}
              </button>
            </div>
          </form>
        </section>

        {/* Right: Official Printable Form Sheet Preview */}
        <section className="xl:col-span-6 space-y-3 print:w-full print:max-w-none print:space-y-0">
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 no-print">
            <div className="text-xs font-semibold text-slate-700">
              {previewEntry
                ? `Pratinjau Arsip (#${previewEntry.no} — ${formatIndonesianShortDate(previewEntry.tanggal)})`
                : 'Pratinjau Langsung Format Surat Tanda Terima'}
            </div>
            <div className="flex items-center gap-2">
              {previewEntry && (
                <button
                  type="button"
                  onClick={() => setPreviewEntry(null)}
                  className="h-8 px-2.5 border border-slate-200 bg-white text-xs font-medium text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Kembali ke Input
                </button>
              )}
              {activeReceiptData.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleCopyItems(activeReceiptData.items, 'preview')}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedId === 'preview' ? 'Tersalin' : 'Salin Daftar'}
                </button>
              )}
              <button
                type="button"
                onClick={handlePrintCurrent}
                className="inline-flex items-center gap-1.5 h-8 px-3 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak / Simpan PDF
              </button>
            </div>
          </div>

          <div
            id="tanda-terima-sj-print-sheet"
            className="tanda-terima-sj-sheet bg-white border border-slate-200 rounded-xl p-5 sm:p-8 text-black font-sans print-container"
          >
            {/* Header matching Dashboard Terpusat.pdf */}
            <div className="grid grid-cols-[128px_1fr_128px] sm:grid-cols-[164px_1fr_164px] print:grid-cols-[175px_1fr_175px] items-center gap-2 pb-3 border-b-2 border-black">
              {/* Left: FUMIRA Logo */}
              <div className="flex items-center justify-start">
                <div className="h-10 sm:h-12 print:h-12 w-32 sm:w-40 print:w-44 overflow-hidden flex items-center justify-start">
                  <img
                    src="/assets/aistudio/Gemini_Generated_Image_ilz0ujilz0ujilz0_fcf80d9d.jfif"
                    alt="FUMIRA"
                    className="w-full h-full object-cover object-center scale-[1.12]"
                  />
                </div>
              </div>

              {/* Center: Title + Date */}
              <div className="text-center space-y-1">
                <h1 className="text-sm sm:text-base font-bold tracking-wide text-slate-900 uppercase leading-tight">
                  SURAT TANDA TERIMA
                </h1>
                <div className="text-sm sm:text-base font-bold tracking-wide text-slate-900 uppercase leading-tight">
                  SURAT JALAN WAREHOUSE
                </div>
                <div className="pt-1 text-xs sm:text-[13px] text-slate-800">
                  <span className="font-normal">Hari, Tanggal:</span>
                  <span className="inline-block w-3 sm:w-5" />
                  <span className="font-bold text-black">
                    {activeReceiptData.tanggal
                      ? formatIndonesianDate(activeReceiptData.tanggal)
                      : '................................'}
                  </span>
                </div>
              </div>

              {/* Right: Argo Manunggal Group Logo */}
              <div className="flex items-center justify-end">
                <ArgoManunggalLogo />
              </div>
            </div>

            {/* 3-Column Pair Table */}
            <div className="mt-4 overflow-x-auto print:overflow-visible">
              <table className="w-full border-collapse border border-black text-[11px] sm:text-xs text-black">
                <thead>
                  <tr>
                    {[0, 1, 2].map((colIdx) => (
                      <React.Fragment key={colIdx}>
                        <th className="border border-black py-2 px-1.5 text-center font-bold w-[28px] sm:w-[34px]">
                          No
                        </th>
                        <th className="border border-black py-1.5 px-2 text-center font-normal leading-tight">
                          <div className="font-bold text-[11px] sm:text-xs">Surat Jalan</div>
                          <div className="text-[10px] sm:text-[11px]">
                            (kembali dari transportir)
                          </div>
                        </th>
                      </React.Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: sheetRowsPerCol }).map((_, rowIdx) => {
                    const idx1 = rowIdx;
                    const idx2 = sheetRowsPerCol + rowIdx;
                    const idx3 = sheetRowsPerCol * 2 + rowIdx;

                    const val1 = activeReceiptData.items[idx1] ?? '';
                    const val2 = activeReceiptData.items[idx2] ?? '';
                    const val3 = activeReceiptData.items[idx3] ?? '';

                    const showNo2 = activeReceiptData.items.length > sheetRowsPerCol || Boolean(val2);
                    const showNo3 =
                      activeReceiptData.items.length > sheetRowsPerCol * 2 || Boolean(val3);

                    return (
                      <tr key={rowIdx}>
                        {/* Pair 1 */}
                        <td className="border border-black h-7 px-1 text-center font-bold tabular-nums">
                          {idx1 + 1}
                        </td>
                        <td className="border border-black h-7 px-2 text-center font-mono text-[11px] sm:text-xs break-all">
                          {val1}
                        </td>

                        {/* Pair 2 */}
                        <td className="border border-black h-7 px-1 text-center font-bold tabular-nums">
                          {showNo2 ? idx2 + 1 : ''}
                        </td>
                        <td className="border border-black h-7 px-2 text-center font-mono text-[11px] sm:text-xs break-all">
                          {val2}
                        </td>

                        {/* Pair 3 */}
                        <td className="border border-black h-7 px-1 text-center font-bold tabular-nums">
                          {showNo3 ? idx3 + 1 : ''}
                        </td>
                        <td className="border border-black h-7 px-2 text-center font-mono text-[11px] sm:text-xs break-all">
                          {val3}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Signature Section */}
            <div className="mt-7 print:mt-6 grid grid-cols-4 gap-2 sm:gap-4 text-center text-[11px] sm:text-xs text-slate-900">
              <div className="flex flex-col items-center">
                <div className="font-normal">Yang menyerahkan</div>
                <div className="h-14 print:h-12" />
                <div className="whitespace-nowrap">
                  (
                  {activeReceiptData.yangMenyerahkan ? (
                    <span className="px-2 font-medium">{activeReceiptData.yangMenyerahkan}</span>
                  ) : (
                    <span className="inline-block w-20 sm:w-24" />
                  )}
                  )
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="font-normal">Security</div>
                <div className="h-14 print:h-12" />
                <div className="whitespace-nowrap">
                  (
                  {activeReceiptData.security ? (
                    <span className="px-2 font-medium">{activeReceiptData.security}</span>
                  ) : (
                    <span className="inline-block w-20 sm:w-24" />
                  )}
                  )
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="font-normal">Messenger/Driver</div>
                <div className="h-14 print:h-12" />
                <div className="whitespace-nowrap">
                  (
                  {activeReceiptData.messengerDriver ? (
                    <span className="px-2 font-medium">{activeReceiptData.messengerDriver}</span>
                  ) : (
                    <span className="inline-block w-20 sm:w-24" />
                  )}
                  )
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="font-normal">Yang menerima</div>
                <div className="h-14 print:h-12" />
                <div className="whitespace-nowrap">
                  (
                  {activeReceiptData.yangMenerima ? (
                    <span className="px-2 font-medium">{activeReceiptData.yangMenerima}</span>
                  ) : (
                    <span className="inline-block w-20 sm:w-24" />
                  )}
                  )
                </div>
              </div>
            </div>

            {/* Footer Note */}
            <p className="mt-7 print:mt-6 text-[11px] sm:text-xs italic text-slate-900 leading-relaxed">
              Note: Tanda terima yang sudah di tandatangan oleh &ldquo;Security &amp;
              Messenger/Driver&rdquo;, mohon untuk dikembalikan kepada operator warehouse.
            </p>
          </div>
        </section>
      </div>

      {/* Saved Archive Section (Hidden when printing) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[210px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nomor Surat Jalan, penandatangan, catatan..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <input
                aria-label="Filter tanggal tanda terima"
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setFilterDate(filterDate === todayStr ? '' : todayStr)}
                className={`h-9 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filterDate === todayStr
                    ? 'border-blue-700 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Hari Ini
              </button>
              {filterDate && filterDate !== todayStr && (
                <button
                  type="button"
                  onClick={() => setFilterDate('')}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Semua Tanggal
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={() => exportTandaTerimaSjCsv(filteredEntries)}
              className="inline-flex items-center gap-1.5 h-9 px-3 border border-slate-200 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>

            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={() => exportTandaTerimaSjXlsx(filteredEntries)}
              className="inline-flex items-center gap-1.5 h-9 px-3 border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-medium rounded-lg hover:bg-emerald-100 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-11 bg-slate-100 rounded-lg" />
            ))}
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              {entries.length === 0
                ? 'Belum ada Surat Tanda Terima Surat Jalan tersimpan.'
                : 'Tidak ada data tanda terima yang cocok dengan filter.'}
            </p>
            <p className="text-xs text-slate-500">
              {entries.length === 0
                ? 'Tempel daftar nomor Surat Jalan pada panel di atas lalu klik Simpan Tanda Terima.'
                : 'Ubah kata kunci pencarian atau pilih Semua Tanggal.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-center border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  <th className="py-3 px-4 text-center">No</th>
                  <th className="py-3 px-4 text-center">Hari, Tanggal</th>
                  <th className="py-3 px-4 text-center">Jml SJ</th>
                  <th className="py-3 px-4 text-center">Daftar Surat Jalan</th>
                  <th className="py-3 px-4 text-center">Penandatangan / Catatan</th>
                  <th className="py-3 px-4 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredEntries.map((item) => {
                  const isConfirming = confirmDeleteId === item.id;
                  const isPreviewing = previewEntry?.id === item.id;
                  const previewItems = item.items.slice(0, 8);
                  const remainingCount = item.items.length - previewItems.length;

                  const signerSummary = [
                    item.yangMenyerahkan ? `Serah: ${item.yangMenyerahkan}` : '',
                    item.security ? `Sec: ${item.security}` : '',
                    item.messengerDriver ? `Driver: ${item.messengerDriver}` : '',
                    item.yangMenerima ? `Terima: ${item.yangMenerima}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isPreviewing ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-4 text-center font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {item.no}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="font-medium text-slate-900">
                          {formatIndonesianDate(item.tanggal)}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-slate-400">
                          {item.tanggal}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold tabular-nums text-blue-700 whitespace-nowrap">
                        {item.itemCount}
                      </td>
                      <td className="py-3 px-4 text-center min-w-[240px] max-w-md">
                        <div className="flex flex-wrap justify-center gap-1">
                          {previewItems.map((sj, idx) => (
                            <span
                              key={`${item.id}-${idx}`}
                              className="inline-block px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-mono text-slate-800"
                            >
                              {sj}
                            </span>
                          ))}
                          {remainingCount > 0 && (
                            <span className="inline-block px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-700">
                              +{remainingCount} lainnya
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center text-xs text-slate-600 min-w-[160px] max-w-xs">
                        {signerSummary && <div className="text-slate-700">{signerSummary}</div>}
                        {item.catatan && (
                          <div className="text-slate-500 mt-0.5 italic">{item.catatan}</div>
                        )}
                        {!signerSummary && !item.catatan && (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={async () => {
                                setDeletingId(item.id);
                                try {
                                  await onDelete(item);
                                  if (previewEntry?.id === item.id) {
                                    setPreviewEntry(null);
                                  }
                                  if (editingEntry?.id === item.id) {
                                    handleCancelEdit();
                                  }
                                } finally {
                                  setDeletingId(null);
                                  setConfirmDeleteId(null);
                                }
                              }}
                              className="px-2.5 py-1 rounded-md bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                            >
                              {deletingId === item.id ? 'Menghapus...' : 'Hapus'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-md border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="Pratinjau Form"
                              onClick={() => {
                                setPreviewEntry(item);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Cetak Form"
                              onClick={() => handlePrintEntry(item)}
                              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Salin Daftar Surat Jalan"
                              onClick={() => handleCopyItems(item.items, item.id)}
                              className="p-1.5 rounded-lg text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                            >
                              {copiedId === item.id ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              title="Edit Tanda Terima"
                              onClick={() => handleStartEdit(item)}
                              className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Hapus Tanda Terima"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
