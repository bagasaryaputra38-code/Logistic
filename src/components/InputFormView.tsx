import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  ClipboardPaste,
  RefreshCw,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import {
  DeliveryFormState,
  DeliveryReport,
  MtdMode,
  VALIDATION_LIMITS,
} from '../types/delivery';
import {
  computeAutoMtdFromPrevious,
  computeSegmentDailyTotals,
  findPreviousMonthReport,
  formatIndonesianDate,
  formatNumber,
  generateWhatsAppReport,
  INITIAL_NOV_19_SAMPLE,
  isEndOfMonthDate,
  parseWhatsAppReport,
  roundTon,
} from '../utils/deliveryCalculations';

interface InputFormViewProps {
  reports: DeliveryReport[];
  onSave: (form: DeliveryFormState) => Promise<void>;
  onCancel: () => void;
  isSaving: boolean;
}

const SAMPLE_WA_PROMPT = generateWhatsAppReport(INITIAL_NOV_19_SAMPLE, {
  useDashForZero: false,
});

function getDefaultNewDate(reports: DeliveryReport[]): string {
  const realReports = [...reports].sort((a, b) => b.date.localeCompare(a.date));
  if (realReports.length > 0) {
    const latest = realReports[0].date;
    const [y, m, d] = latest.split('-').map(Number);
    const next = new Date(y, (m || 1) - 1, (d || 1) + 1);
    const yyyy = next.getFullYear();
    const mm = String(next.getMonth() + 1).padStart(2, '0');
    const dd = String(next.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return new Date().toISOString().slice(0, 10);
}

interface DraftRowInputProps {
  label: string;
  value: number;
  onChange: (raw: string) => void;
  id: string;
  emphasized?: boolean;
  readOnly?: boolean;
  badge?: string;
  hint?: string;
  containGroup?: number;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

const NUMBER_INPUT_NO_SPINNER_CLASS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const DraftRowInput: React.FC<DraftRowInputProps> = ({
  label,
  value,
  onChange,
  id,
  emphasized = false,
  readOnly = false,
  badge,
  hint,
  containGroup,
  onKeyDown,
}) => (
  <div className="py-2 space-y-1">
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 min-w-0">
        <label
          htmlFor={id}
          className={`text-xs sm:text-sm ${
            emphasized ? 'font-semibold text-slate-900' : 'text-slate-700'
          }`}
        >
          {label}
        </label>
        {badge && (
          <span className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-semibold text-blue-700 whitespace-nowrap">
            {badge}
          </span>
        )}
      </div>
      <div className="relative w-36 sm:w-40 shrink-0">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          autoComplete="off"
          readOnly={readOnly}
          tabIndex={readOnly ? -1 : 0}
          data-contain-group={containGroup}
          value={value === 0 ? '' : value}
          placeholder="0"
          onFocus={(e) => {
            if (!readOnly) e.currentTarget.select();
          }}
          onWheel={(e) => e.currentTarget.blur()}
          onKeyDown={onKeyDown}
          onChange={(e) => {
            if (!readOnly) onChange(e.target.value);
          }}
          className={`w-full h-10 pl-3 pr-8 rounded-lg border text-sm font-mono tabular-nums text-right focus:outline-none ${NUMBER_INPUT_NO_SPINNER_CLASS} ${
            readOnly
              ? 'border-slate-200 bg-slate-100 font-semibold text-slate-800 cursor-default'
              : emphasized
                ? 'border-slate-300 bg-slate-50 font-semibold text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100'
                : 'border-slate-300 bg-white text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100'
          }`}
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 pointer-events-none">
          t
        </span>
      </div>
    </div>
    {hint && (
      <div className="text-[11px] font-mono tabular-nums text-slate-500 text-right">
        {hint}
      </div>
    )}
  </div>
);

function computeAutoOthersValues(form: Pick<
  DeliveryFormState,
  | 'dailyJktTotal'
  | 'dailySmgTotal'
  | 'jktIndustri'
  | 'jktProjectForming'
  | 'jktIsbsRitel'
  | 'smgIndustri'
  | 'smgProjectForming'
  | 'smgIsbsRitel'
  | 'mtdJktTotal'
  | 'mtdSmgTotal'
  | 'mtdJktProjectForming'
  | 'mtdJktIndustri'
  | 'mtdJktIsbsRitel'
  | 'mtdSmgProjectForming'
  | 'mtdSmgIndustri'
  | 'mtdSmgIsbsRitel'
>) {
  const jktOtherRaw =
    form.dailyJktTotal - form.jktIndustri - form.jktProjectForming - form.jktIsbsRitel;
  const smgOtherRaw =
    form.dailySmgTotal - form.smgIndustri - form.smgProjectForming - form.smgIsbsRitel;

  const mtdJktOtherRaw =
    form.mtdJktTotal -
    form.mtdJktProjectForming -
    form.mtdJktIndustri -
    form.mtdJktIsbsRitel;
  const mtdSmgOtherRaw =
    form.mtdSmgTotal -
    form.mtdSmgProjectForming -
    form.mtdSmgIndustri -
    form.mtdSmgIsbsRitel;

  return {
    jktOthers: roundTon(Math.max(jktOtherRaw, 0)),
    smgOthers: roundTon(Math.max(smgOtherRaw, 0)),
    jktRemainderRaw: Math.round(jktOtherRaw * 100) / 100,
    smgRemainderRaw: Math.round(smgOtherRaw * 100) / 100,
    mtdJktOthers: roundTon(Math.max(mtdJktOtherRaw, 0)),
    mtdSmgOthers: roundTon(Math.max(mtdSmgOtherRaw, 0)),
    mtdJktRemainderRaw: Math.round(mtdJktOtherRaw * 100) / 100,
    mtdSmgRemainderRaw: Math.round(mtdSmgOtherRaw * 100) / 100,
  };
}

export const InputFormView: React.FC<InputFormViewProps> = ({
  reports,
  onSave,
  onCancel,
  isSaving,
}) => {
  const initialDate = getDefaultNewDate(reports);
  const initialPrev = findPreviousMonthReport(reports, initialDate);

  const [autoOthers, setAutoOthers] = useState<boolean>(true);
  const formRef = useRef<HTMLFormElement | null>(null);

  const [form, setForm] = useState<DeliveryFormState>(() => {
    const autoMtd = computeAutoMtdFromPrevious(
      {
        jktProjectForming: 0,
        jktIndustri: 0,
        jktIsbsRitel: 0,
        jktOthers: 0,
        smgProjectForming: 0,
        smgIndustri: 0,
        smgIsbsRitel: 0,
        smgOthers: 0,
      },
      initialPrev
    );
    return {
      date: initialDate,
      jktProjectForming: 0,
      jktIndustri: 0,
      jktIsbsRitel: 0,
      jktOthers: 0,
      smgProjectForming: 0,
      smgIndustri: 0,
      smgIsbsRitel: 0,
      smgOthers: 0,
      mtdMode: 'auto',
      ...autoMtd,
      notes: '',
      isBackDate:
        isEndOfMonthDate(initialDate) && reports.some((r) => r.date === initialDate),
    };
  });

  const [showWaImporter, setShowWaImporter] = useState(false);
  const [waRawText, setWaRawText] = useState('');
  const [waFeedback, setWaFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const existingReportsForDate = useMemo(
    () => reports.filter((r) => r.date === form.date),
    [reports, form.date]
  );

  const isEndOfMonth = useMemo(() => isEndOfMonthDate(form.date), [form.date]);
  const isAdditionalEndOfMonth = isEndOfMonth && existingReportsForDate.length > 0;
  const isLockedDuplicate = !isEndOfMonth && existingReportsForDate.length > 0;
  const effectiveIsBackDate =
    isEndOfMonth && (isAdditionalEndOfMonth || Boolean(form.isBackDate));

  const previousReport = useMemo(
    () => findPreviousMonthReport(reports, form.date),
    [reports, form.date]
  );

  const parseInputNum = (raw: string): number => {
    const cleaned = raw.replace(',', '.').trim();
    if (cleaned === '' || cleaned === '-') return 0;
    const num = Number(cleaned);
    if (Number.isNaN(num) || num < 0) return 0;
    return Math.min(num, VALIDATION_LIMITS.MAX_MTD_TON);
  };

  const applyFormCalculations = (
    draft: DeliveryFormState,
    prevReport: DeliveryReport | null,
    useAutoOthers: boolean,
    preserveTodayTotals: boolean
  ): DeliveryFormState => {
    let next = { ...draft };

    if (useAutoOthers) {
      const autoOthersVals = computeAutoOthersValues(next);
      next.jktOthers = autoOthersVals.jktOthers;
      next.smgOthers = autoOthersVals.smgOthers;
    }

    if (next.mtdMode === 'auto') {
      const autoMtd = computeAutoMtdFromPrevious(next, prevReport);
      next = {
        ...next,
        ...autoMtd,
        dailyJktTotal: preserveTodayTotals ? next.dailyJktTotal : autoMtd.dailyJktTotal,
        dailySmgTotal: preserveTodayTotals ? next.dailySmgTotal : autoMtd.dailySmgTotal,
      };
    }

    if (useAutoOthers) {
      const autoOthersVals = computeAutoOthersValues(next);
      next.mtdJktOthers = autoOthersVals.mtdJktOthers;
      next.mtdSmgOthers = autoOthersVals.mtdSmgOthers;
    }

    return next;
  };

  // Update a segment daily field, auto-recomputing Others (when autoOthers is ON) and MTD (when mtdMode is 'auto')
  const handleDailySegmentChange = (
    field:
      | 'jktProjectForming'
      | 'jktIndustri'
      | 'jktIsbsRitel'
      | 'jktOthers'
      | 'smgProjectForming'
      | 'smgIndustri'
      | 'smgIsbsRitel'
      | 'smgOthers',
    raw: string
  ) => {
    const val = parseInputNum(raw);
    setForm((prev) => {
      const next = { ...prev, [field]: val };
      return applyFormCalculations(next, previousReport, autoOthers, autoOthers);
    });
  };

  // Update TODAY or MTD Total fields.
  // Editing TODAY (dailyJktTotal / dailySmgTotal) keeps mtdMode intact and auto-updates Others.
  const handleDirectTotalChange = (
    field:
      | 'dailyJktTotal'
      | 'dailySmgTotal'
      | 'mtdJktTotal'
      | 'mtdSmgTotal'
      | 'mtdCombinedTotal'
      | 'mtdJktProjectForming'
      | 'mtdJktIndustri'
      | 'mtdJktIsbsRitel'
      | 'mtdJktOthers'
      | 'mtdSmgProjectForming'
      | 'mtdSmgIndustri'
      | 'mtdSmgIsbsRitel'
      | 'mtdSmgOthers',
    raw: string
  ) => {
    const val = parseInputNum(raw);
    setForm((prev) => {
      if (field === 'dailyJktTotal' || field === 'dailySmgTotal') {
        const next: DeliveryFormState = {
          ...prev,
          [field]: val,
        };
        return applyFormCalculations(next, previousReport, autoOthers, true);
      }

      const next: DeliveryFormState = {
        ...prev,
        mtdMode: 'manual',
        [field]: val,
      };
      if (field === 'mtdJktTotal' || field === 'mtdSmgTotal') {
        next.mtdCombinedTotal = roundTon(next.mtdJktTotal + next.mtdSmgTotal);
      }
      if (
        autoOthers &&
        field !== 'mtdCombinedTotal' &&
        field !== 'mtdJktOthers' &&
        field !== 'mtdSmgOthers'
      ) {
        const autoOthersVals = computeAutoOthersValues(next);
        next.mtdJktOthers = autoOthersVals.mtdJktOthers;
        next.mtdSmgOthers = autoOthersVals.mtdSmgOthers;
      }
      return next;
    });
  };

  const handleToggleAutoOthers = (enabled: boolean) => {
    setAutoOthers(enabled);
    if (enabled) {
      setForm((prev) => applyFormCalculations(prev, previousReport, true, true));
    }
  };

  const handleDateChange = (newDate: string) => {
    const prevForNewDate = findPreviousMonthReport(reports, newDate);
    const endOfMonth = isEndOfMonthDate(newDate);
    const hasExistingOnNewDate = reports.some((r) => r.date === newDate);
    setFormError(null);
    setForm((prev) => {
      const next: DeliveryFormState = {
        ...prev,
        date: newDate,
        isBackDate: endOfMonth && hasExistingOnNewDate,
      };
      return applyFormCalculations(next, prevForNewDate, autoOthers, autoOthers);
    });
  };

  const handleModeSwitch = (mode: MtdMode) => {
    if (mode === 'auto') {
      setForm((prev) =>
        applyFormCalculations({ ...prev, mtdMode: 'auto' }, previousReport, autoOthers, autoOthers)
      );
    } else {
      setForm((prev) => ({
        ...prev,
        mtdMode: 'manual',
      }));
    }
  };

  const handleSyncTodayFromSegments = () => {
    setForm((prev) => {
      const seg = computeSegmentDailyTotals(prev);
      const mtdJkt = roundTon(
        prev.mtdJktProjectForming +
          prev.mtdJktIndustri +
          prev.mtdJktIsbsRitel +
          prev.mtdJktOthers
      );
      const mtdSmg = roundTon(
        prev.mtdSmgProjectForming +
          prev.mtdSmgIndustri +
          prev.mtdSmgIsbsRitel +
          prev.mtdSmgOthers
      );
      return {
        ...prev,
        dailyJktTotal: seg.jkt,
        dailySmgTotal: seg.smg,
        mtdJktTotal: mtdJkt,
        mtdSmgTotal: mtdSmg,
        mtdCombinedTotal: roundTon(mtdJkt + mtdSmg),
      };
    });
  };

  const handleResetZero = () => {
    setAutoOthers(true);
    setForm((prev) => ({
      ...prev,
      dailyJktTotal: 0,
      dailySmgTotal: 0,
      jktProjectForming: 0,
      jktIndustri: 0,
      jktIsbsRitel: 0,
      jktOthers: 0,
      smgProjectForming: 0,
      smgIndustri: 0,
      smgIsbsRitel: 0,
      smgOthers: 0,
      mtdMode: 'manual',
      mtdJktProjectForming: 0,
      mtdJktIndustri: 0,
      mtdJktIsbsRitel: 0,
      mtdJktOthers: 0,
      mtdSmgProjectForming: 0,
      mtdSmgIndustri: 0,
      mtdSmgIsbsRitel: 0,
      mtdSmgOthers: 0,
      mtdJktTotal: 0,
      mtdSmgTotal: 0,
      mtdCombinedTotal: 0,
      notes: '',
    }));
  };

  const handleParseWa = () => {
    const result = parseWhatsAppReport(waRawText);
    if (!result.success) {
      setWaFeedback({ type: 'err', msg: result.error || 'Gagal memproses teks.' });
      return;
    }
    const mergedForAutoCheck: DeliveryFormState = {
      ...form,
      ...result.data,
    };
    const autoCheck = computeAutoOthersValues(mergedForAutoCheck);
    const hasCustomOthersFromWa =
      (result.data.jktOthers !== undefined && result.data.jktOthers !== autoCheck.jktOthers) ||
      (result.data.smgOthers !== undefined && result.data.smgOthers !== autoCheck.smgOthers) ||
      (result.data.mtdJktOthers !== undefined &&
        result.data.mtdJktOthers !== autoCheck.mtdJktOthers) ||
      (result.data.mtdSmgOthers !== undefined &&
        result.data.mtdSmgOthers !== autoCheck.mtdSmgOthers);

    if (hasCustomOthersFromWa) {
      setAutoOthers(false);
    }

    setForm((prev) => {
      const merged: DeliveryFormState = {
        ...prev,
        ...result.data,
      };
      const targetEndOfMonth = isEndOfMonthDate(merged.date);
      const targetHasExisting = reports.some((r) => r.date === merged.date);
      merged.isBackDate = targetEndOfMonth
        ? targetHasExisting || Boolean(result.data.isBackDate)
        : false;
      const seg = computeSegmentDailyTotals(merged);
      if (result.data.dailyJktTotal === undefined) {
        merged.dailyJktTotal = seg.jkt;
      }
      if (result.data.dailySmgTotal === undefined) {
        merged.dailySmgTotal = seg.smg;
      }
      if (!hasCustomOthersFromWa && autoOthers) {
        const computedOthers = computeAutoOthersValues(merged);
        if (result.data.jktOthers === undefined) merged.jktOthers = computedOthers.jktOthers;
        if (result.data.smgOthers === undefined) merged.smgOthers = computedOthers.smgOthers;
        if (result.data.mtdJktOthers === undefined && result.data.mtdJktTotal !== undefined) {
          merged.mtdJktOthers = computedOthers.mtdJktOthers;
        }
        if (result.data.mtdSmgOthers === undefined && result.data.mtdSmgTotal !== undefined) {
          merged.mtdSmgOthers = computedOthers.mtdSmgOthers;
        }
      }
      if (result.data.mtdJktTotal === undefined) {
        merged.mtdJktTotal = roundTon(
          merged.mtdJktProjectForming +
            merged.mtdJktIndustri +
            merged.mtdJktIsbsRitel +
            merged.mtdJktOthers
        );
      }
      if (result.data.mtdSmgTotal === undefined) {
        merged.mtdSmgTotal = roundTon(
          merged.mtdSmgProjectForming +
            merged.mtdSmgIndustri +
            merged.mtdSmgIsbsRitel +
            merged.mtdSmgOthers
        );
      }
      if (result.data.mtdCombinedTotal === undefined) {
        merged.mtdCombinedTotal = roundTon(merged.mtdJktTotal + merged.mtdSmgTotal);
      }
      return merged;
    });
    setWaFeedback({
      type: 'ok',
      msg: `Berhasil mengekstrak ${result.matchedFields} data dari teks WhatsApp.`,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!VALIDATION_LIMITS.DATE_REGEX.test(form.date)) {
      setFormError('Tanggal laporan tidak valid.');
      return;
    }

    if (isLockedDuplicate) {
      setFormError(
        `Data tanggal ${form.date} sudah tersimpan sebagai data final dan tidak dapat diedit atau ditimpa.`
      );
      return;
    }

    try {
      await onSave({
        ...form,
        isBackDate: effectiveIsBackDate,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan laporan.');
    }
  };

  const focusFirstInputInContainer = (targetGroup: number) => {
    const root = formRef.current;
    if (!root) return false;
    const candidates = Array.from(
      root.querySelectorAll<HTMLElement>(
        `[data-contain-group="${targetGroup}"]:not([readonly]):not([disabled])`
      )
    ).filter((el) => el.tabIndex !== -1);
    if (candidates.length > 0) {
      candidates[0].focus();
      return true;
    }
    return false;
  };

  const focusAdjacentField = (current: HTMLElement, direction: 1 | -1) => {
    const root = formRef.current;
    if (!root) return;
    const focusables = Array.from(
      root.querySelectorAll<HTMLElement>(
        'input:not([disabled]):not([readonly]), textarea:not([disabled]):not([readonly]), button[type="submit"]:not([disabled])'
      )
    ).filter((el) => el.tabIndex !== -1);
    const idx = focusables.indexOf(current);
    if (idx === -1) return;
    const nextEl = focusables[idx + direction];
    if (nextEl) {
      nextEl.focus();
    }
  };

  const handleFieldKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    containGroup: number
  ) => {
    const target = e.currentTarget;
    const isTextarea = target.tagName === 'TEXTAREA';
    const isNumberInput =
      target instanceof HTMLInputElement && target.type === 'number';

    if (
      e.key === 'PageDown' ||
      ((e.altKey || e.ctrlKey) && (e.key === 'ArrowDown' || e.key === 'ArrowRight'))
    ) {
      e.preventDefault();
      for (let g = containGroup + 1; g <= 6; g += 1) {
        if (focusFirstInputInContainer(g)) return;
      }
      const submitBtn = formRef.current?.querySelector<HTMLButtonElement>(
        'button[type="submit"]:not([disabled])'
      );
      submitBtn?.focus();
      return;
    }

    if (
      e.key === 'PageUp' ||
      ((e.altKey || e.ctrlKey) && (e.key === 'ArrowUp' || e.key === 'ArrowLeft'))
    ) {
      e.preventDefault();
      for (let g = containGroup - 1; g >= 0; g -= 1) {
        if (focusFirstInputInContainer(g)) return;
      }
      return;
    }

    if (isNumberInput && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      return;
    }

    if (e.key === 'Enter' && !isTextarea) {
      e.preventDefault();
      focusAdjacentField(target, e.shiftKey ? -1 : 1);
    }
  };

  const pfCombined = roundTon(form.mtdJktProjectForming + form.mtdSmgProjectForming);
  const indCombined = roundTon(form.mtdJktIndustri + form.mtdSmgIndustri);
  const isbsCombined = roundTon(form.mtdJktIsbsRitel + form.mtdSmgIsbsRitel);
  const othersCombined = roundTon(form.mtdJktOthers + form.mtdSmgOthers);
  const autoOthersPreview = computeAutoOthersValues(form);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header + Quick Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Input Delivery Harian
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Susunan input disamakan dengan draft laporan harian (TODAY, Project forming, Industri, ISBS Ritel, Others). Gunakan <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px]">Tab</kbd> / <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px]">Enter</kbd> untuk pindah kolom atau <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px]">Alt+↓/↑</kbd> untuk loncat antar container.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            onClick={handleResetZero}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Kosongkan (0)
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowWaImporter((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 bg-slate-50 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            <ClipboardPaste className="w-4 h-4 text-blue-700" />
            {showWaImporter ? 'Tutup Impor WA' : 'Impor Teks WhatsApp'}
          </button>
        </div>
      </div>

      {/* Collapsible WhatsApp Text Importer */}
      {showWaImporter && (
        <div className="bg-white border border-blue-200 rounded-xl p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Tempel Laporan Format WhatsApp
              </h3>
              <p className="text-xs text-slate-500">
                Mendukung baris TODAY (Jkt, Total Jkt, Smg, Total Smg, Total Delv Jkt&amp;Smg) dan seluruh Note segmen
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setWaRawText(SAMPLE_WA_PROMPT);
                setWaFeedback(null);
              }}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 underline cursor-pointer self-start sm:self-auto"
            >
              Gunakan Contoh 19 Nov 2026
            </button>
          </div>

          <textarea
            value={waRawText}
            onChange={(e) => setWaRawText(e.target.value)}
            rows={7}
            placeholder="Tempel teks 'Informasi delv hari Kamis, 19 November 2026...' di sini"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-mono text-slate-800 focus:bg-white focus:border-blue-600 focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              {waFeedback && (
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    waFeedback.type === 'ok' ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {waFeedback.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <AlertCircle className="w-4 h-4" />
                  )}
                  {waFeedback.msg}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleParseWa}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white text-xs sm:text-sm font-medium rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
            >
              Ekstrak ke Formulir
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <form ref={formRef} onSubmit={handleSubmit} autoComplete="off" className="space-y-6">
        {formError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-2.5 text-sm text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Date & Calculation Mode Header (Container 0) */}
        <section
          role="region"
          aria-label="Tanggal Laporan dan Mode Perhitungan"
          className="bg-white border border-slate-200 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-shadow rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
        >
          <div className="lg:col-span-5 space-y-1.5">
            <label htmlFor="report-date" className="block text-xs font-semibold text-slate-700">
              Informasi delv hari (Tanggal Laporan)
            </label>
            <input
              id="report-date"
              type="date"
              required
              autoComplete="off"
              data-contain-group={0}
              value={form.date}
              onKeyDown={(e) => handleFieldKeyDown(e, 0)}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs text-slate-600 font-medium">
                {formatIndonesianDate(form.date)}
              </p>
              {effectiveIsBackDate && (
                <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900">
                  (BACK DATE)
                </span>
              )}
            </div>
            {isEndOfMonth && (
              <div className="pt-1">
                {isAdditionalEndOfMonth ? (
                  <div className="text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    Tanggal akhir bulan ({existingReportsForDate.length} data sudah ada). Inputan
                    tambahan diizinkan dan otomatis diberi tag <strong>(BACK DATE)</strong>.
                  </div>
                ) : (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(form.isBackDate)}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, isBackDate: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    <span>
                      Tandai sebagai <strong>(BACK DATE)</strong> (inputan akhir bulan)
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Mode Perhitungan Total Akumulasi:
              </span>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => handleModeSwitch('auto')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    form.mtdMode === 'auto'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Otomatis dari Segmen
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => handleModeSwitch('manual')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    form.mtdMode === 'manual'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Manual (Sesuai Draft)
                </button>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-600">
              {previousReport ? (
                <span>
                  Akumulasi hari sebelumnya ({formatIndonesianDate(previousReport.date)}): JKT{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    {formatNumber(previousReport.mtdJktTotal)} t
                  </strong>{' '}
                  · SMG{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    {formatNumber(previousReport.mtdSmgTotal)} t
                  </strong>
                  . Mengisi angka langsung di kolom <strong>TODAY</strong> atau <strong>Total</strong> otomatis beralih ke mode Manual.
                </span>
              ) : (
                <span>
                  Belum ada catatan hari sebelumnya di bulan ini. Anda dapat langsung mengisi angka
                  pada blok <strong>TODAY</strong> dan seluruh segmen sesuai draft.
                </span>
              )}
              {isAdditionalEndOfMonth && (
                <div className="text-amber-800 font-medium mt-1">
                  Sudah tercatat {existingReportsForDate.length} inputan pada tanggal akhir bulan{' '}
                  {form.date}. Inputan baru ini tetap dapat disimpan dengan tag{' '}
                  <strong>(BACK DATE)</strong>.
                </div>
              )}
              {isLockedDuplicate && (
                <div className="text-red-700 font-semibold mt-1">
                  Data tanggal {form.date} sudah tersimpan sebagai data final dan tidak dapat diedit atau ditimpa. Silakan pilih tanggal lain (inputan lebih dari 1 kali hanya berlaku di tanggal akhir bulan).
                </div>
              )}
            </div>
          </div>
        </section>

        {/* BLOK TODAY (Container 1) */}
        <section
          role="region"
          aria-label="TODAY"
          className="bg-white border border-slate-200 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-shadow rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold tracking-wide">TODAY</h3>
              <p className="text-xs text-slate-300">
                Ringkasan pengiriman hari ini dan total akumulasi Jkt &amp; Smg
              </p>
            </div>
            <button
              type="button"
              tabIndex={-1}
              onClick={handleSyncTodayFromSegments}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-lg transition-colors self-start sm:self-auto cursor-pointer"
            >
              <Calculator className="w-3.5 h-3.5" />
              Hitung Ulang dari 4 Segmen
            </button>
          </div>

          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 divide-y md:divide-y-0 divide-slate-200">
            <div className="divide-y divide-slate-100">
              <DraftRowInput
                id="today-jkt"
                label="Jkt"
                value={form.dailyJktTotal}
                containGroup={1}
                onKeyDown={(e) => handleFieldKeyDown(e, 1)}
                onChange={(v) => handleDirectTotalChange('dailyJktTotal', v)}
              />
              <DraftRowInput
                id="today-total-jkt"
                label="Total Jkt"
                value={form.mtdJktTotal}
                containGroup={1}
                onKeyDown={(e) => handleFieldKeyDown(e, 1)}
                onChange={(v) => handleDirectTotalChange('mtdJktTotal', v)}
                emphasized
              />
            </div>

            <div className="divide-y divide-slate-100">
              <DraftRowInput
                id="today-smg"
                label="Smg"
                value={form.dailySmgTotal}
                containGroup={1}
                onKeyDown={(e) => handleFieldKeyDown(e, 1)}
                onChange={(v) => handleDirectTotalChange('dailySmgTotal', v)}
              />
              <DraftRowInput
                id="today-total-smg"
                label="Total Smg"
                value={form.mtdSmgTotal}
                containGroup={1}
                onKeyDown={(e) => handleFieldKeyDown(e, 1)}
                onChange={(v) => handleDirectTotalChange('mtdSmgTotal', v)}
                emphasized
              />
            </div>
          </div>

          <div className="px-5 py-3.5 bg-blue-50/60 border-t border-slate-200 flex items-center justify-between gap-4">
            <label
              htmlFor="today-total-combined"
              className="text-sm font-bold text-blue-950"
            >
              Total Delv Jkt&amp;Smg
            </label>
            <div className="relative w-44">
              <input
                id="today-total-combined"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                autoComplete="off"
                data-contain-group={1}
                value={form.mtdCombinedTotal === 0 ? '' : form.mtdCombinedTotal}
                placeholder="0"
                onFocus={(e) => e.currentTarget.select()}
                onWheel={(e) => e.currentTarget.blur()}
                onKeyDown={(e) => handleFieldKeyDown(e, 1)}
                onChange={(e) => handleDirectTotalChange('mtdCombinedTotal', e.target.value)}
                className={`w-full h-11 pl-3 pr-8 rounded-lg border border-blue-300 bg-white text-base font-bold font-mono tabular-nums text-right text-blue-950 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none ${NUMBER_INPUT_NO_SPINNER_CLASS}`}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500 pointer-events-none">
                t
              </span>
            </div>
          </div>
        </section>

        {/* 4 SEGMENT BLOCKS (Containers 2..5) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Note : Project forming (Container 2) */}
          <section
            role="region"
            aria-label="Note Project forming"
            className="bg-white border border-slate-200 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-shadow rounded-xl overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">Note : Project forming</h3>
              </div>
              <div className="px-5 py-2 divide-y divide-slate-100">
                <DraftRowInput
                  id="pf-jkt"
                  label="Project forming(Jkt)"
                  value={form.jktProjectForming}
                  containGroup={2}
                  onKeyDown={(e) => handleFieldKeyDown(e, 2)}
                  onChange={(v) => handleDailySegmentChange('jktProjectForming', v)}
                />
                <DraftRowInput
                  id="pf-mtd-jkt"
                  label="Total Project forming(Jkt)"
                  value={form.mtdJktProjectForming}
                  containGroup={2}
                  onKeyDown={(e) => handleFieldKeyDown(e, 2)}
                  onChange={(v) => handleDirectTotalChange('mtdJktProjectForming', v)}
                />
                <DraftRowInput
                  id="pf-smg"
                  label="Project forming(Smg)"
                  value={form.smgProjectForming}
                  containGroup={2}
                  onKeyDown={(e) => handleFieldKeyDown(e, 2)}
                  onChange={(v) => handleDailySegmentChange('smgProjectForming', v)}
                />
                <DraftRowInput
                  id="pf-mtd-smg"
                  label="Total Project forming (Smg)"
                  value={form.mtdSmgProjectForming}
                  containGroup={2}
                  onKeyDown={(e) => handleFieldKeyDown(e, 2)}
                  onChange={(v) => handleDirectTotalChange('mtdSmgProjectForming', v)}
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-800">Total Project forming Jkt&amp;Smg</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatNumber(pfCombined)} t
              </span>
            </div>
          </section>

          {/* Note : Industri (Container 3) */}
          <section
            role="region"
            aria-label="Note Industri"
            className="bg-white border border-slate-200 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-shadow rounded-xl overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">Note : Industri</h3>
              </div>
              <div className="px-5 py-2 divide-y divide-slate-100">
                <DraftRowInput
                  id="ind-jkt"
                  label="Industri (Jkt)"
                  value={form.jktIndustri}
                  containGroup={3}
                  onKeyDown={(e) => handleFieldKeyDown(e, 3)}
                  onChange={(v) => handleDailySegmentChange('jktIndustri', v)}
                />
                <DraftRowInput
                  id="ind-mtd-jkt"
                  label="Total Industri (Jkt)"
                  value={form.mtdJktIndustri}
                  containGroup={3}
                  onKeyDown={(e) => handleFieldKeyDown(e, 3)}
                  onChange={(v) => handleDirectTotalChange('mtdJktIndustri', v)}
                />
                <DraftRowInput
                  id="ind-smg"
                  label="Industri (Smg)"
                  value={form.smgIndustri}
                  containGroup={3}
                  onKeyDown={(e) => handleFieldKeyDown(e, 3)}
                  onChange={(v) => handleDailySegmentChange('smgIndustri', v)}
                />
                <DraftRowInput
                  id="ind-mtd-smg"
                  label="Total Industri (Smg)"
                  value={form.mtdSmgIndustri}
                  containGroup={3}
                  onKeyDown={(e) => handleFieldKeyDown(e, 3)}
                  onChange={(v) => handleDirectTotalChange('mtdSmgIndustri', v)}
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-800">Total Industri Jkt&amp;Smg</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatNumber(indCombined)} t
              </span>
            </div>
          </section>

          {/* ISBS Ritel (Container 4) */}
          <section
            role="region"
            aria-label="ISBS Ritel"
            className="bg-white border border-slate-200 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-shadow rounded-xl overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">ISBS Ritel</h3>
              </div>
              <div className="px-5 py-2 divide-y divide-slate-100">
                <DraftRowInput
                  id="isbs-jkt"
                  label="ISBS Ritel (Jkt)"
                  value={form.jktIsbsRitel}
                  containGroup={4}
                  onKeyDown={(e) => handleFieldKeyDown(e, 4)}
                  onChange={(v) => handleDailySegmentChange('jktIsbsRitel', v)}
                />
                <DraftRowInput
                  id="isbs-mtd-jkt"
                  label="Total ISBS Ritel (Jkt)"
                  value={form.mtdJktIsbsRitel}
                  containGroup={4}
                  onKeyDown={(e) => handleFieldKeyDown(e, 4)}
                  onChange={(v) => handleDirectTotalChange('mtdJktIsbsRitel', v)}
                />
                <DraftRowInput
                  id="isbs-smg"
                  label="ISBS (Smg)"
                  value={form.smgIsbsRitel}
                  containGroup={4}
                  onKeyDown={(e) => handleFieldKeyDown(e, 4)}
                  onChange={(v) => handleDailySegmentChange('smgIsbsRitel', v)}
                />
                <DraftRowInput
                  id="isbs-mtd-smg"
                  label="Total ISBS (Smg)"
                  value={form.mtdSmgIsbsRitel}
                  containGroup={4}
                  onKeyDown={(e) => handleFieldKeyDown(e, 4)}
                  onChange={(v) => handleDirectTotalChange('mtdSmgIsbsRitel', v)}
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-800">Total Delv ISBS Jkt&amp;Smg</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatNumber(isbsCombined)} t
              </span>
            </div>
          </section>

          {/* Others (Container 5) */}
          <section
            role="region"
            aria-label="Others"
            className="bg-white border border-slate-200 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-shadow rounded-xl overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Others</h3>
                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => handleToggleAutoOthers(true)}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      autoOthers
                        ? 'bg-white text-blue-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Otomatis
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => handleToggleAutoOthers(false)}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      !autoOthers
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Manual
                  </button>
                </div>
              </div>
              <div className="px-5 py-2 divide-y divide-slate-100">
                <DraftRowInput
                  id="oth-jkt"
                  label="Others (Jkt)"
                  value={form.jktOthers}
                  readOnly={autoOthers}
                  badge={autoOthers ? 'Otomatis' : undefined}
                  containGroup={5}
                  onKeyDown={(e) => handleFieldKeyDown(e, 5)}
                  onChange={(v) => handleDailySegmentChange('jktOthers', v)}
                />
                <DraftRowInput
                  id="oth-mtd-jkt"
                  label="Total Others (Jkt)"
                  value={form.mtdJktOthers}
                  readOnly={autoOthers}
                  badge={autoOthers ? 'Otomatis' : undefined}
                  containGroup={5}
                  onKeyDown={(e) => handleFieldKeyDown(e, 5)}
                  onChange={(v) => handleDirectTotalChange('mtdJktOthers', v)}
                />
                <DraftRowInput
                  id="oth-smg"
                  label="Others (Smg)"
                  value={form.smgOthers}
                  readOnly={autoOthers}
                  badge={autoOthers ? 'Otomatis' : undefined}
                  containGroup={5}
                  onKeyDown={(e) => handleFieldKeyDown(e, 5)}
                  onChange={(v) => handleDailySegmentChange('smgOthers', v)}
                />
                <DraftRowInput
                  id="oth-mtd-smg"
                  label="Total Others (Smg)"
                  value={form.mtdSmgOthers}
                  readOnly={autoOthers}
                  badge={autoOthers ? 'Otomatis' : undefined}
                  containGroup={5}
                  onKeyDown={(e) => handleFieldKeyDown(e, 5)}
                  onChange={(v) => handleDirectTotalChange('mtdSmgOthers', v)}
                />
              </div>

              {autoOthers &&
                (autoOthersPreview.jktRemainderRaw < 0 ||
                  autoOthersPreview.smgRemainderRaw < 0 ||
                  autoOthersPreview.mtdJktRemainderRaw < 0 ||
                  autoOthersPreview.mtdSmgRemainderRaw < 0) && (
                  <div className="mx-5 mb-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 space-y-0.5">
                    {autoOthersPreview.jktRemainderRaw < 0 && (
                      <div>
                        Total Industri + Project + ISBS (Jkt) melebihi TODAY Jkt sebesar{' '}
                        <strong className="font-mono">
                          {formatNumber(Math.abs(autoOthersPreview.jktRemainderRaw))} t
                        </strong>
                        , Others (Jkt) diset ke 0.
                      </div>
                    )}
                    {autoOthersPreview.mtdJktRemainderRaw < 0 && (
                      <div>
                        Total Project forming + Industri + ISBS Ritel (Jkt) melebihi Total Jkt sebesar{' '}
                        <strong className="font-mono">
                          {formatNumber(Math.abs(autoOthersPreview.mtdJktRemainderRaw))} t
                        </strong>
                        , Total Others (Jkt) diset ke 0.
                      </div>
                    )}
                    {autoOthersPreview.smgRemainderRaw < 0 && (
                      <div>
                        Total Industri + Project + ISBS (Smg) melebihi TODAY Smg sebesar{' '}
                        <strong className="font-mono">
                          {formatNumber(Math.abs(autoOthersPreview.smgRemainderRaw))} t
                        </strong>
                        , Others (Smg) diset ke 0.
                      </div>
                    )}
                    {autoOthersPreview.mtdSmgRemainderRaw < 0 && (
                      <div>
                        Total Project forming + Industri + ISBS Ritel (Smg) melebihi Total Smg sebesar{' '}
                        <strong className="font-mono">
                          {formatNumber(Math.abs(autoOthersPreview.mtdSmgRemainderRaw))} t
                        </strong>
                        , Total Others (Smg) diset ke 0.
                      </div>
                    )}
                  </div>
                )}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-800">Total Delv Others Jkt&amp;Smg</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatNumber(othersCombined)} t
              </span>
            </div>
          </section>
        </div>

        {/* Notes & Action Bar (Container 6) */}
        <section
          role="region"
          aria-label="Catatan dan Simpan Laporan"
          className="bg-white border border-slate-200 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-shadow rounded-xl p-5 space-y-4"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="report-notes" className="text-xs font-semibold text-slate-700">
                Catatan Tambahan (Opsional)
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {form.notes.length}/{VALIDATION_LIMITS.MAX_NOTES_LENGTH}
              </span>
            </div>
            <textarea
              id="report-notes"
              rows={2}
              autoComplete="off"
              data-contain-group={6}
              maxLength={VALIDATION_LIMITS.MAX_NOTES_LENGTH}
              value={form.notes}
              onKeyDown={(e) => handleFieldKeyDown(e, 6)}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Contoh: Penyesuaian muatan atau catatan operasional..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              tabIndex={-1}
              onClick={onCancel}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 border border-slate-200 bg-white text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
              Batal
            </button>

            <button
              type="submit"
              disabled={isSaving || isLockedDuplicate}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 focus:ring-2 focus:ring-blue-300 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {isSaving ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {isSaving
                ? 'Menyimpan...'
                : effectiveIsBackDate
                  ? 'Simpan (BACK DATE) & Lihat Rekap'
                  : 'Simpan & Lihat Rekap Otomatis'}
            </button>
          </div>
        </section>
      </form>
    </div>
  );
};
