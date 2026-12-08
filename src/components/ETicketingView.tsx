import React, { useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Edit3,
  Eraser,
  Eye,
  FileDown,
  FileSpreadsheet,
  PenTool,
  Printer,
  RefreshCw,
  Save,
  Search,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import {
  exportETicketingCsv,
  exportETicketingXlsx,
  getNextETicketingNoForDate,
} from '../services/eTicketingService';
import {
  E_TICKETING_CATEGORIES,
  ETicketingCategory,
  ETicketingEntry,
  ETicketingFormState,
  ETicketingParafType,
  VALIDATION_LIMITS,
} from '../types/delivery';
import {
  formatIndonesianShortDate,
  parseDateParts,
} from '../utils/deliveryCalculations';

interface ETicketingViewProps {
  entries: ETicketingEntry[];
  onSave: (form: ETicketingFormState, existing?: ETicketingEntry | null) => Promise<void>;
  onDelete: (entry: ETicketingEntry) => Promise<void>;
  isLoading: boolean;
}

const BULAN_UPPER_ID = [
  'JANUARI',
  'FEBRUARI',
  'MARET',
  'APRIL',
  'MEI',
  'JUNI',
  'JULI',
  'AGUSTUS',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DESEMBER',
];

function getLocalDateYYYYMMDD(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatETicketingDateUpper(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const dt = parseDateParts(dateStr);
  const tgl = dt.getDate();
  const bulan = BULAN_UPPER_ID[dt.getMonth()] ?? '';
  const tahun = dt.getFullYear();
  return `${tgl} ${bulan} ${tahun}`;
}

/**
 * Official paraf image for Ricky Steven on the e-Ticketing form (bolded for crisp print).
 */
const ParafRickySvg: React.FC<{ className?: string }> = ({ className = 'w-28 h-20' }) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filterId = `et_ricky_bold_${safeId}`;
  const clipId = `et_ricky_clip_${safeId}`;

  return (
    <svg
      viewBox="0 0 350 294"
      className={`${className} mix-blend-multiply select-none`}
      aria-label="Paraf Ricky Steven"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="0" y="18" width="350" height="276" />
        </clipPath>
        <filter id={filterId} x="-5%" y="-5%" width="110%" height="110%">
          <feColorMatrix
            type="matrix"
            values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 1 0"
            result="gray"
          />
          <feMorphology in="gray" operator="erode" radius="1.65" result="thick" />
          <feComponentTransfer in="thick">
            <feFuncR type="linear" slope="2.8" intercept="-1.4" />
            <feFuncG type="linear" slope="2.8" intercept="-1.4" />
            <feFuncB type="linear" slope="2.8" intercept="-1.4" />
          </feComponentTransfer>
        </filter>
      </defs>
      <image
        href="/assets/aistudio/image_7ac6de18.png"
        x="0"
        y="0"
        width="350"
        height="294"
        clipPath={`url(#${clipId})`}
        filter={`url(#${filterId})`}
        preserveAspectRatio="xMidYMid meet"
      />
    </svg>
  );
};

/**
 * Official paraf image for Sumaryo on the e-Ticketing form.
 */
const ParafSumaryoSvg: React.FC<{ className?: string }> = ({ className = 'w-28 h-14' }) => (
  <div className={`${className} flex items-center justify-center overflow-hidden`}>
    <img
      src="/assets/aistudio/image_543e9299.png"
      alt="Paraf Sumaryo"
      className="w-full h-full object-contain object-center mix-blend-multiply select-none"
    />
  </div>
);

const ParafRenderer: React.FC<{
  type: ETicketingParafType;
  customPath?: string;
  signerName: string;
}> = ({ type, customPath, signerName }) => {
  if (type === 'preset_ricky') {
    return <ParafRickySvg className="w-28 h-20 mx-auto" />;
  }
  if (type === 'preset_sumaryo') {
    return <ParafSumaryoSvg className="w-28 h-14 mx-auto" />;
  }
  if (type === 'custom' && customPath) {
    return (
      <svg viewBox="0 0 220 90" className="w-32 h-14 mx-auto" aria-label={`Paraf ${signerName}`}>
        <path
          d={customPath}
          fill="none"
          stroke="#0f172a"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return <div className="h-14" />;
};

interface ParafPadProps {
  label: string;
  valuePath: string;
  onChangePath: (nextPath: string) => void;
}

const ParafPad: React.FC<ParafPadProps> = ({ label, valuePath, onChangePath }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [livePath, setLivePath] = useState<string>('');

  const getPoint = (e: React.PointerEvent<SVGSVGElement>): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / Math.max(rect.width, 1)) * 220);
    const y = Math.round(((e.clientY - rect.top) / Math.max(rect.height, 1)) * 90);
    return {
      x: Math.max(0, Math.min(220, x)),
      y: Math.max(0, Math.min(90, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getPoint(e);
    const base = valuePath ? `${valuePath} ` : '';
    const next = `${base}M ${pt.x} ${pt.y}`;
    if (next.length <= VALIDATION_LIMITS.MAX_E_TICKETING_PARAF_PATH_LENGTH) {
      setLivePath(next);
      setIsDrawing(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDrawing) return;
    const pt = getPoint(e);
    setLivePath((prev) => {
      const candidate = `${prev} L ${pt.x} ${pt.y}`;
      return candidate.length <= VALIDATION_LIMITS.MAX_E_TICKETING_PARAF_PATH_LENGTH
        ? candidate
        : prev;
    });
  };

  const handlePointerUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    if (livePath) {
      onChangePath(livePath);
    }
  };

  const displayedPath = isDrawing ? livePath : valuePath;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-slate-600">
        <span>Gambar Paraf {label} (gesek dengan mouse/sentuh)</span>
        <button
          type="button"
          onClick={() => {
            setLivePath('');
            onChangePath('');
          }}
          className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-medium cursor-pointer"
        >
          <Eraser className="w-3 h-3" />
          Hapus Coretan
        </button>
      </div>
      <svg
        ref={svgRef}
        viewBox="0 0 220 90"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="w-full h-24 rounded-lg border border-dashed border-slate-300 bg-white touch-none cursor-crosshair"
      >
        {displayedPath && (
          <path
            d={displayedPath}
            fill="none"
            stroke="#0f172a"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
};

export const ETicketingView: React.FC<ETicketingViewProps> = ({
  entries,
  onSave,
  onDelete,
  isLoading,
}) => {
  const todayStr = getLocalDateYYYYMMDD();

  const [documentNo, setDocumentNo] = useState<string>('');
  const [category, setCategory] = useState<ETicketingCategory>('General');
  const [modulName, setModulName] = useState<string>('');
  const [tanggal, setTanggal] = useState<string>(todayStr);
  const [requested, setRequested] = useState<string>('Finished Good');
  const [company, setCompany] = useState<string>('Fumira');
  const [purposeReason, setPurposeReason] = useState<string>('');
  const [notes, setNotes] = useState<string>('Untuk proses pembuatan surat jalan');
  const [requestedBy, setRequestedBy] = useState<string>('Ricky Steven');
  const [requestedParafType, setRequestedParafType] =
    useState<ETicketingParafType>('preset_ricky');
  const [requestedParafPath, setRequestedParafPath] = useState<string>('');
  const [approvedBy, setApprovedBy] = useState<string>('Sumaryo');
  const [approvedParafType, setApprovedParafType] =
    useState<ETicketingParafType>('preset_sumaryo');
  const [approvedParafPath, setApprovedParafPath] = useState<string>('');

  const [editingEntry, setEditingEntry] = useState<ETicketingEntry | null>(null);
  const [previewEntry, setPreviewEntry] = useState<ETicketingEntry | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const purposeInputRef = useRef<HTMLTextAreaElement | null>(null);

  const previewNo = useMemo(() => {
    if (editingEntry && editingEntry.tanggal === tanggal) {
      return editingEntry.no;
    }
    return getNextETicketingNoForDate(entries, tanggal);
  }, [entries, tanggal, editingEntry]);

  const countOnSelectedDate = useMemo(
    () => entries.filter((e) => e.tanggal === tanggal).length,
    [entries, tanggal]
  );

  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return entries.filter((item) => {
      if (filterDate && item.tanggal !== filterDate) return false;
      if (!q) return true;
      return (
        String(item.no).includes(q) ||
        item.documentNo.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.modulName.toLowerCase().includes(q) ||
        item.requested.toLowerCase().includes(q) ||
        item.company.toLowerCase().includes(q) ||
        item.purposeReason.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q) ||
        item.requestedBy.toLowerCase().includes(q) ||
        item.approvedBy.toLowerCase().includes(q) ||
        formatETicketingDateUpper(item.tanggal).toLowerCase().includes(q)
      );
    });
  }, [entries, searchTerm, filterDate]);

  const activeTicketData = useMemo(() => {
    if (previewEntry) {
      return previewEntry;
    }
    return {
      no: previewNo,
      documentNo: documentNo.trim(),
      category,
      modulName: modulName.trim(),
      tanggal,
      requested: requested.trim() || 'Finished Good',
      company: company.trim() || 'Fumira',
      purposeReason: purposeReason.trim(),
      notes: notes.trim(),
      requestedBy: requestedBy.trim() || 'Ricky Steven',
      requestedParafType,
      requestedParafPath,
      approvedBy: approvedBy.trim() || 'Sumaryo',
      approvedParafType,
      approvedParafPath,
    };
  }, [
    previewEntry,
    previewNo,
    documentNo,
    category,
    modulName,
    tanggal,
    requested,
    company,
    purposeReason,
    notes,
    requestedBy,
    requestedParafType,
    requestedParafPath,
    approvedBy,
    approvedParafType,
    approvedParafPath,
  ]);

  const applyTemplate = (kind: 'unblock_sj' | 'reset_user') => {
    setPreviewEntry(null);
    setStatusMsg(null);
    setCategory('General');
    setModulName('');
    setRequested('Finished Good');
    setCompany('Fumira');
    setRequestedBy('Ricky Steven');
    setRequestedParafType('preset_ricky');
    setApprovedBy('Sumaryo');
    setApprovedParafType('preset_sumaryo');
    if (kind === 'unblock_sj') {
      setPurposeReason('Tolong dibukakan otorisasi user FMRWHCBT1 yang terblock');
      setNotes('Untuk proses pembuatan surat jalan');
    } else {
      setPurposeReason('Tolong bantu reset otorisasi / password user FMRWHCBT1');
      setNotes('Untuk kelancaran operasional pembuatan surat jalan');
    }
    setTimeout(() => {
      purposeInputRef.current?.focus();
    }, 50);
  };

  const resetAfterSave = () => {
    setDocumentNo('');
    setPurposeReason('');
    setEditingEntry(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setPreviewEntry(null);

    if (!VALIDATION_LIMITS.DATE_REGEX.test(tanggal)) {
      setStatusMsg({ type: 'err', text: 'Format Date tidak valid.' });
      return;
    }
    if (!requested.trim()) {
      setStatusMsg({ type: 'err', text: 'Kolom Requested wajib diisi.' });
      return;
    }
    if (!company.trim()) {
      setStatusMsg({ type: 'err', text: 'Kolom Company wajib diisi.' });
      return;
    }
    if (!purposeReason.trim()) {
      setStatusMsg({ type: 'err', text: 'Purpose / Reason wajib diisi.' });
      purposeInputRef.current?.focus();
      return;
    }
    if (!requestedBy.trim()) {
      setStatusMsg({ type: 'err', text: 'Nama Requested by wajib diisi.' });
      return;
    }
    if (!approvedBy.trim()) {
      setStatusMsg({ type: 'err', text: 'Nama Approved by wajib diisi.' });
      return;
    }

    setIsSubmitting(true);
    try {
      await onSave(
        {
          documentNo: documentNo.trim(),
          category,
          modulName: category === 'Modul' ? modulName.trim() : '',
          tanggal,
          requested: requested.trim(),
          company: company.trim(),
          purposeReason: purposeReason.trim(),
          notes: notes.trim(),
          requestedBy: requestedBy.trim(),
          requestedParafType,
          requestedParafPath: requestedParafType === 'custom' ? requestedParafPath : '',
          approvedBy: approvedBy.trim(),
          approvedParafType,
          approvedParafPath: approvedParafType === 'custom' ? approvedParafPath : '',
        },
        editingEntry
      );
      setStatusMsg({
        type: 'ok',
        text: editingEntry
          ? `Formulir e-Ticketing #${editingEntry.no} berhasil diperbarui.`
          : `Formulir e-Ticketing #${previewNo} berhasil disimpan.`,
      });
      resetAfterSave();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan formulir e-Ticketing.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartEdit = (entry: ETicketingEntry) => {
    setPreviewEntry(null);
    setEditingEntry(entry);
    setDocumentNo(entry.documentNo || '');
    setCategory(entry.category);
    setModulName(entry.modulName || '');
    setTanggal(entry.tanggal);
    setRequested(entry.requested || 'Finished Good');
    setCompany(entry.company || 'Fumira');
    setPurposeReason(entry.purposeReason || '');
    setNotes(entry.notes || '');
    setRequestedBy(entry.requestedBy || 'Ricky Steven');
    setRequestedParafType(entry.requestedParafType || 'preset_ricky');
    setRequestedParafPath(entry.requestedParafPath || '');
    setApprovedBy(entry.approvedBy || 'Sumaryo');
    setApprovedParafType(entry.approvedParafType || 'preset_sumaryo');
    setApprovedParafPath(entry.approvedParafPath || '');
    setStatusMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingEntry(null);
    setDocumentNo('');
    setCategory('General');
    setModulName('');
    setTanggal(todayStr);
    setRequested('Finished Good');
    setCompany('Fumira');
    setPurposeReason('');
    setNotes('Untuk proses pembuatan surat jalan');
    setRequestedBy('Ricky Steven');
    setRequestedParafType('preset_ricky');
    setRequestedParafPath('');
    setApprovedBy('Sumaryo');
    setApprovedParafType('preset_sumaryo');
    setApprovedParafPath('');
    setStatusMsg(null);
  };

  const handlePrintCurrent = () => {
    window.print();
  };

  const handlePrintEntry = (entry: ETicketingEntry) => {
    setPreviewEntry(entry);
    setTimeout(() => {
      window.print();
    }, 90);
  };

  return (
    <div className="space-y-6 print:space-y-0">
      {/* Top Header Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span>Formulir Otorisasi &amp; IT Support</span>
            <span aria-hidden="true">·</span>
            <span>Total Tiket Tersimpan: {entries.length}</span>
            <span aria-hidden="true">·</span>
            <span>
              Tanggal {formatIndonesianShortDate(tanggal)}: {countOnSelectedDate} tiket
            </span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Formulir e-Ticketing</h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <a
            href="/assets/aistudio/E-Ticketing__19_Oktober_2026__76390ae6.pdf"
            download="E-Ticketing_Template.pdf"
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Unduh Contoh PDF
          </a>
          <div className="flex items-center gap-3 px-4 py-2 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">
              <div>No Urut ({formatIndonesianShortDate(tanggal)})</div>
              <div className="text-[11px] text-slate-400">Otomatis per tanggal</div>
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-blue-700">
              #{previewNo}
            </div>
          </div>
        </div>
      </div>

      {/* Main Two-Column Grid: Input Form + Official e-Ticketing Sheet Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start print:block print:space-y-0">
        {/* Form Card */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Ticket className="w-4 h-4 text-blue-700 shrink-0" />
              <h3 className="text-base font-semibold text-slate-900">
                {editingEntry
                  ? `Edit e-Ticketing #${editingEntry.no} (${formatIndonesianShortDate(editingEntry.tanggal)})`
                  : 'Input Formulir e-Ticketing'}
              </h3>
            </div>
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

          <form onSubmit={handleSubmit} className="p-5 space-y-5">
            {/* Quick Templates */}
            {!editingEntry && (
              <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Isi Cepat Template Umum
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => applyTemplate('unblock_sj')}
                    className="h-8 px-3 rounded-lg border border-blue-300 bg-white text-xs font-semibold text-blue-800 hover:bg-blue-50 cursor-pointer"
                  >
                    Buka User Terblock (FMRWHCBT1)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTemplate('reset_user')}
                    className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Reset Otorisasi User
                  </button>
                </div>
              </div>
            )}

            {/* Category Selection */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700">Category</span>
              <div className="grid grid-cols-3 gap-2">
                {E_TICKETING_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setPreviewEntry(null);
                      setCategory(cat);
                    }}
                    className={`h-10 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      category === cat
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              {category === 'Modul' && (
                <input
                  type="text"
                  maxLength={VALIDATION_LIMITS.MAX_E_TICKETING_MODUL_LENGTH}
                  placeholder="Nama Modul (contoh: SD / MM / Warehouse)"
                  value={modulName}
                  onChange={(e) => {
                    setPreviewEntry(null);
                    setModulName(e.target.value);
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Date */}
              <div className="space-y-1.5">
                <label
                  htmlFor="et-tanggal"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Date
                </label>
                <input
                  id="et-tanggal"
                  type="date"
                  required
                  value={tanggal}
                  onChange={(e) => {
                    setPreviewEntry(null);
                    setTanggal(e.target.value);
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <p className="text-[11px] font-serif text-slate-600">
                  {formatETicketingDateUpper(tanggal)}
                </p>
              </div>

              {/* Document No */}
              <div className="space-y-1.5">
                <label
                  htmlFor="et-doc-no"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Document No (Opsional)
                </label>
                <input
                  id="et-doc-no"
                  type="text"
                  maxLength={VALIDATION_LIMITS.MAX_E_TICKETING_DOC_NO_LENGTH}
                  placeholder="Biarkan kosong jika diisi IT/Admin"
                  value={documentNo}
                  onChange={(e) => {
                    setPreviewEntry(null);
                    setDocumentNo(e.target.value);
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {/* Requested */}
              <div className="space-y-1.5">
                <label
                  htmlFor="et-requested"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Requested
                </label>
                <input
                  id="et-requested"
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.MAX_E_TICKETING_REQUESTED_LENGTH}
                  value={requested}
                  onChange={(e) => {
                    setPreviewEntry(null);
                    setRequested(e.target.value);
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {/* Company */}
              <div className="space-y-1.5">
                <label
                  htmlFor="et-company"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Company
                </label>
                <input
                  id="et-company"
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.MAX_E_TICKETING_COMPANY_LENGTH}
                  value={company}
                  onChange={(e) => {
                    setPreviewEntry(null);
                    setCompany(e.target.value);
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Purpose / Reason */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="et-purpose"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Purpose / Reason
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {purposeReason.length}/{VALIDATION_LIMITS.MAX_E_TICKETING_PURPOSE_LENGTH}
                </span>
              </div>
              <textarea
                ref={purposeInputRef}
                id="et-purpose"
                required
                rows={3}
                maxLength={VALIDATION_LIMITS.MAX_E_TICKETING_PURPOSE_LENGTH}
                placeholder="Contoh: Tolong dibukakan otorisasi user FMRWHCBT1 yang terblock"
                value={purposeReason}
                onChange={(e) => {
                  setPreviewEntry(null);
                  setPurposeReason(e.target.value);
                }}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-blue-600 focus:outline-none resize-y"
              />
            </div>

            {/* Notes */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="et-notes"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Notes
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {notes.length}/{VALIDATION_LIMITS.MAX_E_TICKETING_NOTES_LENGTH}
                </span>
              </div>
              <textarea
                id="et-notes"
                rows={2}
                maxLength={VALIDATION_LIMITS.MAX_E_TICKETING_NOTES_LENGTH}
                placeholder="Contoh: Untuk proses pembuatan surat jalan"
                value={notes}
                onChange={(e) => {
                  setPreviewEntry(null);
                  setNotes(e.target.value);
                }}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-blue-600 focus:outline-none resize-y"
              />
            </div>

            {/* Penandatangan & Paraf */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <PenTool className="w-3.5 h-3.5 text-blue-700" />
                <span>Requested by &amp; Approved by (Sertakan Paraf)</span>
              </div>

              {/* Requested by */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="et-req-by"
                      className="block text-[11px] font-semibold text-slate-600"
                    >
                      Nama Requested by
                    </label>
                    <input
                      id="et-req-by"
                      type="text"
                      required
                      maxLength={VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH}
                      value={requestedBy}
                      onChange={(e) => {
                        setPreviewEntry(null);
                        setRequestedBy(e.target.value);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="et-req-paraf"
                      className="block text-[11px] font-semibold text-slate-600"
                    >
                      Paraf Requested by
                    </label>
                    <select
                      id="et-req-paraf"
                      value={requestedParafType}
                      onChange={(e) => {
                        setPreviewEntry(null);
                        setRequestedParafType(e.target.value as ETicketingParafType);
                      }}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
                    >
                      <option value="preset_ricky">Paraf Ricky Steven</option>
                      <option value="preset_sumaryo">Paraf Sumaryo</option>
                      <option value="custom">Gambar Paraf Manual</option>
                      <option value="none">Tanpa Paraf</option>
                    </select>
                  </div>
                </div>

                {requestedParafType === 'custom' && (
                  <ParafPad
                    label="Requested by"
                    valuePath={requestedParafPath}
                    onChangePath={(p) => {
                      setPreviewEntry(null);
                      setRequestedParafPath(p);
                    }}
                  />
                )}
              </div>

              {/* Approved by */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="et-app-by"
                      className="block text-[11px] font-semibold text-slate-600"
                    >
                      Nama Approved by
                    </label>
                    <input
                      id="et-app-by"
                      type="text"
                      required
                      maxLength={VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH}
                      value={approvedBy}
                      onChange={(e) => {
                        setPreviewEntry(null);
                        setApprovedBy(e.target.value);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="et-app-paraf"
                      className="block text-[11px] font-semibold text-slate-600"
                    >
                      Paraf Approved by
                    </label>
                    <select
                      id="et-app-paraf"
                      value={approvedParafType}
                      onChange={(e) => {
                        setPreviewEntry(null);
                        setApprovedParafType(e.target.value as ETicketingParafType);
                      }}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
                    >
                      <option value="preset_sumaryo">Paraf Sumaryo</option>
                      <option value="preset_ricky">Paraf Ricky Steven</option>
                      <option value="custom">Gambar Paraf Manual</option>
                      <option value="none">Tanpa Paraf</option>
                    </select>
                  </div>
                </div>

                {approvedParafType === 'custom' && (
                  <ParafPad
                    label="Approved by"
                    valuePath={approvedParafPath}
                    onChangePath={(p) => {
                      setPreviewEntry(null);
                      setApprovedParafPath(p);
                    }}
                  />
                )}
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
                    ? 'Perbarui e-Ticketing'
                    : `Simpan e-Ticketing (#${previewNo})`}
              </button>
            </div>
          </form>
        </section>

        {/* Right: Official e-Ticketing Live Preview & Printable Sheet */}
        <section className="xl:col-span-6 space-y-3 print:w-full print:max-w-none print:space-y-0">
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 no-print">
            <div className="text-xs font-semibold text-slate-700">
              {previewEntry
                ? `Pratinjau Tiket Tersimpan (#${previewEntry.no} — ${formatIndonesianShortDate(previewEntry.tanggal)})`
                : 'Pratinjau Langsung Format Resmi e-Ticketing'}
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
            id="e-ticketing-print-sheet"
            className="e-ticketing-sheet bg-white border border-slate-200 rounded-xl p-4 sm:p-6 text-black font-serif print-container"
          >
            {/* Outer Framed Box matching E-Ticketing__19_Oktober_2026 PDF */}
            <div className="border-[1.5px] border-black p-3.5 sm:p-5 bg-white">
              {/* Top Row: FUMIRA Logo | e-Ticketing | Document No Box */}
              <div className="grid grid-cols-[120px_1fr_130px] sm:grid-cols-[145px_1fr_165px] items-start gap-2">
                {/* FUMIRA Logo */}
                <div className="pt-1 flex items-center justify-start">
                  <div className="h-9 sm:h-10 w-28 sm:w-36 overflow-hidden flex items-center justify-start">
                    <img
                      src="/assets/aistudio/Gemini_Generated_Image_ilz0ujilz0ujilz0_fcf80d9d.jfif"
                      alt="FUMIRA"
                      className="w-full h-full object-cover object-center scale-[1.12]"
                    />
                  </div>
                </div>

                {/* Title */}
                <div className="text-center pt-1">
                  <h1 className="text-lg sm:text-[22px] font-bold font-serif text-black tracking-tight">
                    e-Ticketing
                  </h1>
                </div>

                {/* Document No Box */}
                <div className="border border-black min-h-[54px] px-2 py-1.5 text-center flex flex-col justify-between">
                  <div className="text-xs sm:text-[13px] font-serif text-black">Document No</div>
                  {activeTicketData.documentNo && (
                    <div className="text-xs sm:text-[13px] font-mono font-semibold text-black break-all pt-1">
                      {activeTicketData.documentNo}
                    </div>
                  )}
                </div>
              </div>

              {/* Metadata Block */}
              <div className="mt-3 space-y-2 text-xs sm:text-[13.5px] font-serif text-black">
                {/* Category */}
                <div className="grid grid-cols-[95px_12px_1fr] sm:grid-cols-[110px_14px_1fr] items-center">
                  <span>Category</span>
                  <span>:</span>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] sm:text-xs font-sans">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`w-3.5 h-3.5 border-[1.5px] border-black inline-flex items-center justify-center ${
                          activeTicketData.category === 'General' ? 'bg-black text-white' : 'bg-white'
                        }`}
                      >
                        {activeTicketData.category === 'General' && (
                          <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" aria-hidden="true">
                            <path
                              d="M2.5 4.2 L6 8 L9.5 4.2"
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </span>
                      <span>General</span>
                    </span>

                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`w-3.5 h-3.5 border-[1.5px] border-black inline-flex items-center justify-center ${
                          activeTicketData.category === 'Master Data'
                            ? 'bg-black text-white'
                            : 'bg-white'
                        }`}
                      >
                        {activeTicketData.category === 'Master Data' && (
                          <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" aria-hidden="true">
                            <path
                              d="M2.5 4.2 L6 8 L9.5 4.2"
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </span>
                      <span>Master Data</span>
                    </span>

                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`w-3.5 h-3.5 border-[1.5px] border-black inline-flex items-center justify-center ${
                          activeTicketData.category === 'Modul' ? 'bg-black text-white' : 'bg-white'
                        }`}
                      >
                        {activeTicketData.category === 'Modul' && (
                          <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" aria-hidden="true">
                            <path
                              d="M2.5 4.2 L6 8 L9.5 4.2"
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </span>
                      <span>
                        Modul :{' '}
                        {activeTicketData.category === 'Modul' && activeTicketData.modulName ? (
                          <span className="underline underline-offset-2 font-serif">
                            {activeTicketData.modulName}
                          </span>
                        ) : (
                          '.......................'
                        )}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Date */}
                <div className="grid grid-cols-[95px_12px_1fr] sm:grid-cols-[110px_14px_1fr] items-baseline">
                  <span>Date</span>
                  <span>:</span>
                  <div>
                    <span className="inline-block min-w-[165px] border-b border-black pb-0.5 text-center sm:text-left px-2">
                      {activeTicketData.tanggal
                        ? formatETicketingDateUpper(activeTicketData.tanggal)
                        : ''}
                    </span>
                  </div>
                </div>

                {/* Requested & Company */}
                <div className="grid grid-cols-[95px_12px_1fr] sm:grid-cols-[110px_14px_1fr] items-baseline">
                  <span>Requested</span>
                  <span>:</span>
                  <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1.5">
                    <span className="inline-block min-w-[155px] border-b border-black pb-0.5 text-center px-2">
                      {activeTicketData.requested}
                    </span>
                    <div className="inline-flex items-baseline gap-2">
                      <span>Company</span>
                      <span>:</span>
                      <span className="inline-block min-w-[140px] border-b border-black pb-0.5 text-center px-2">
                        {activeTicketData.company}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Main Bordered Table */}
              <div className="mt-4">
                <table className="w-full border-collapse text-xs sm:text-[13.5px] font-serif text-black">
                  <tbody>
                    {/* Row 1: Requested by + Purpose / Reason */}
                    <tr>
                      <td className="w-[140px] sm:w-[165px] border border-black p-2.5 text-center align-middle">
                        <div className="flex flex-col items-center justify-between min-h-[126px]">
                          <div>Requested by</div>
                          <div className="my-1 flex items-center justify-center">
                            <ParafRenderer
                              type={activeTicketData.requestedParafType}
                              customPath={activeTicketData.requestedParafPath}
                              signerName={activeTicketData.requestedBy}
                            />
                          </div>
                          <div>{activeTicketData.requestedBy}</div>
                        </div>
                      </td>
                      <td className="border border-black p-3 align-top text-left">
                        <div className="font-bold mb-1">Purpose / Reason</div>
                        <div className="whitespace-pre-line break-words leading-snug">
                          {activeTicketData.purposeReason ||
                            '................................................................................'}
                        </div>
                      </td>
                    </tr>

                    {/* Row 2: Approved by + Notes (separated cleanly like PDF) */}
                    <tr>
                      <td
                        colSpan={2}
                        className="h-2.5 border-x-0 border-t border-b border-black bg-white p-0"
                      />
                    </tr>

                    <tr>
                      <td className="w-[140px] sm:w-[165px] border border-black p-2.5 text-center align-middle">
                        <div className="flex flex-col items-center justify-between min-h-[104px]">
                          <div>Approved by</div>
                          <div className="my-0.5 flex items-center justify-center">
                            <ParafRenderer
                              type={activeTicketData.approvedParafType}
                              customPath={activeTicketData.approvedParafPath}
                              signerName={activeTicketData.approvedBy}
                            />
                          </div>
                          <div>{activeTicketData.approvedBy}</div>
                        </div>
                      </td>
                      <td className="border border-black p-3 align-top text-left">
                        <div className="font-bold mb-1">Notes</div>
                        <div className="whitespace-pre-line break-words leading-snug">
                          {activeTicketData.notes}
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Saved List Section */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[210px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari Document No, purpose, notes, pemohon..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <input
                aria-label="Filter tanggal e-Ticketing"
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
              onClick={() => exportETicketingCsv(filteredEntries)}
              className="inline-flex items-center gap-1.5 h-9 px-3 border border-slate-200 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>

            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={() => exportETicketingXlsx(filteredEntries)}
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
                ? 'Belum ada formulir e-Ticketing tersimpan.'
                : 'Tidak ada tiket yang cocok dengan filter pencarian.'}
            </p>
            <p className="text-xs text-slate-500">
              {entries.length === 0
                ? 'Isi formulir di atas lalu klik Simpan e-Ticketing untuk menyimpan dan mencetak beserta paraf.'
                : 'Ubah kata kunci pencarian atau pilih Semua Tanggal.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  <th className="py-3 px-4 text-center">No</th>
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Requested / Company</th>
                  <th className="py-3 px-4">Purpose / Reason</th>
                  <th className="py-3 px-4">Paraf Penandatangan</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredEntries.map((item) => {
                  const isConfirming = confirmDeleteId === item.id;
                  const isPreviewing = previewEntry?.id === item.id;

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
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900">
                          {formatIndonesianShortDate(item.tanggal)}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-slate-400">
                          {item.documentNo ? `Doc: ${item.documentNo}` : item.tanggal}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold text-slate-800">
                        {item.category}
                        {item.category === 'Modul' && item.modulName ? ` (${item.modulName})` : ''}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-700">
                        <div className="font-medium text-slate-900">{item.requested}</div>
                        <div className="text-slate-500">{item.company}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 min-w-[220px] max-w-sm">
                        <div className="font-medium text-slate-900">{item.purposeReason}</div>
                        {item.notes && <div className="text-slate-500 mt-0.5">{item.notes}</div>}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-700">
                        <div>
                          Req: <strong>{item.requestedBy}</strong>
                          {item.requestedParafType !== 'none' ? ' (Paraf ✓)' : ''}
                        </div>
                        <div className="mt-0.5">
                          App: <strong>{item.approvedBy}</strong>
                          {item.approvedParafType !== 'none' ? ' (Paraf ✓)' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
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
                              title="Pratinjau Tiket"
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
                              title="Cetak Tiket"
                              onClick={() => handlePrintEntry(item)}
                              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Edit Tiket"
                              onClick={() => handleStartEdit(item)}
                              className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Hapus Tiket"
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
