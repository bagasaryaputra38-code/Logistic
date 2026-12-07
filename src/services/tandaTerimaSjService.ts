import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  TandaTerimaSjEntry,
  TandaTerimaSjFormState,
  TandaTerimaSjPayload,
  VALIDATION_LIMITS,
} from '../types/delivery';
import {
  downloadCsvFile,
  downloadXlsxFile,
  formatCsvDateIndonesian,
  getLocalDateStamp,
} from '../utils/csvExport';
import { handleFirestoreError, OperationType } from './deliveryService';

const COLLECTION_NAME = 'tanda_terima_sj';

const BULAN_MAP: Record<string, string> = {
  januari: '01',
  jan: '01',
  februari: '02',
  feb: '02',
  maret: '03',
  mar: '03',
  april: '04',
  apr: '04',
  mei: '05',
  may: '05',
  juni: '06',
  jun: '06',
  juli: '07',
  jul: '07',
  agustus: '08',
  agu: '08',
  aug: '08',
  september: '09',
  sep: '09',
  oktober: '10',
  okt: '10',
  oct: '10',
  november: '11',
  nov: '11',
  desember: '12',
  des: '12',
  dec: '12',
};

export interface ParsedTandaTerimaPaste {
  items: string[];
  detectedDate: string | null;
  duplicateCount: number;
}

function tryDetectDateFromText(line: string): string | null {
  const isoMatch = line.match(/\b(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const slashMatch = line.match(/\b(0?[1-9]|[12]\d|3[01])[/-](0?[1-9]|1[0-2])[/-](\d{4})\b/);
  if (slashMatch) {
    const dd = slashMatch[1].padStart(2, '0');
    const mm = slashMatch[2].padStart(2, '0');
    return `${slashMatch[3]}-${mm}-${dd}`;
  }

  const idDateMatch = line.match(
    /(?:(?:senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu)\s*,\s*)?(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})/i
  );
  if (idDateMatch) {
    const mm = BULAN_MAP[idDateMatch[2].toLowerCase()];
    if (mm) {
      return `${idDateMatch[3]}-${mm}-${idDateMatch[1].padStart(2, '0')}`;
    }
  }

  return null;
}

function isNoiseHeaderToken(token: string): boolean {
  const low = token.trim().toLowerCase();
  if (!low) return true;
  const exactNoise = new Set([
    'no',
    'no.',
    'nomor',
    'surat jalan',
    'no surat jalan',
    'no do',
    'no. do',
    'no delivery order',
    'delivery order',
    'kembali dari transportir',
    '(kembali dari transportir)',
    'surat tanda terima',
    'surat jalan warehouse',
    'tanggal',
    'hari, tanggal',
    'hari, tanggal:',
    'vendor',
    'dokumen',
    'terkirim',
    'proses',
    'belum kembali',
    'yang menyerahkan',
    'security',
    'messenger/driver',
    'yang menerima',
  ]);
  if (exactNoise.has(low)) return true;
  if (/^(hari\s*,?\s*tanggal|surat tanda terima|surat jalan warehouse)/i.test(low)) return true;
  return false;
}

function cleanSingleSuratJalanToken(rawToken: string): string {
  return rawToken
    .replace(/^[\u2022\u25CF\-\*\+•]+\s*/, '')
    .replace(/^\d{1,3}\s*[.)\-:]\s+(?=[a-zA-Z0-9])/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, VALIDATION_LIMITS.MAX_DO_LENGTH);
}

export function parsePastedSuratJalanText(
  raw: string,
  options?: { deduplicate?: boolean }
): ParsedTandaTerimaPaste {
  const deduplicate = options?.deduplicate ?? true;
  if (!raw || !raw.trim()) {
    return { items: [], detectedDate: null, duplicateCount: 0 };
  }

  let detectedDate: string | null = null;
  const extracted: string[] = [];
  const seen = new Set<string>();
  let duplicateCount = 0;

  const lines = raw.split(/\r\n|\r|\n/);

  const pushCandidate = (candidateRaw: string) => {
    const cleaned = cleanSingleSuratJalanToken(candidateRaw);
    if (!cleaned || isNoiseHeaderToken(cleaned)) return;
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return;
    if (/^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(cleaned)) return;

    const normKey = cleaned.toLowerCase();
    if (seen.has(normKey)) {
      duplicateCount += 1;
      if (deduplicate) return;
    }
    seen.add(normKey);
    extracted.push(cleaned);
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (!detectedDate) {
      const maybeDate = tryDetectDateFromText(line);
      if (
        maybeDate &&
        (/hari|tanggal|tgl|senin|selasa|rabu|kamis|jumat|sabtu|minggu/i.test(line) ||
          /^\d{4}-\d{2}-\d{2}$/.test(line) ||
          /^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(line))
      ) {
        detectedDate = maybeDate;
        continue;
      }
    }

    if (isNoiseHeaderToken(line)) continue;

    // Tab-separated paste (e.g., from Excel / Google Sheets / Data Surat Jalan table)
    if (line.includes('\t')) {
      const cells = line
        .split('\t')
        .map((c) => c.trim())
        .filter(Boolean);

      if (cells.length === 0) continue;

      // Filter out pure row numbers (<= 3 digits), date cells, status cells, and headers
      const candidateCells = cells.filter((cell, idx) => {
        if (isNoiseHeaderToken(cell)) return false;
        if (idx === 0 && /^\d{1,3}$/.test(cell) && cells.length > 1) return false;
        if (/^\d{4}-\d{2}-\d{2}$/.test(cell) || /^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(cell)) {
          return false;
        }
        if (/^(terkirim|proses|belum kembali)$/i.test(cell)) return false;
        return true;
      });

      // If this looks like a Data Surat Jalan row (No, Tanggal, No DO, Vendor, Dokumen), pick the DO cell
      // Otherwise if multiple short DO/SJ tokens exist on the row (e.g. copied 3-col form), push each valid token
      const nonVendorCells = candidateCells.filter(
        (c) =>
          !/^(nur jaya|saudara makmur|adil jaya|satya ragam \(sr\)|peta patria|sejahtera pelita mitra \(spm\)|trikusuma jaya perkasa \(tjp\)|konsinyasi|lainnya)$/i.test(
            c
          )
      );

      if (nonVendorCells.length > 0) {
        for (const c of nonVendorCells) {
          if (/^\d{1,3}$/.test(c) && nonVendorCells.length > 1) continue;
          pushCandidate(c);
        }
      }
      continue;
    }

    // Comma or semicolon separated values on a single line (e.g. "461001, 461002, 461003")
    if (/[;,]/.test(line) && !/^(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu)\s*,/i.test(line)) {
      const parts = line.split(/[;,]+/);
      for (const p of parts) {
        pushCandidate(p);
      }
      continue;
    }

    pushCandidate(line);
  }

  return {
    items: extracted.slice(0, VALIDATION_LIMITS.MAX_TANDA_TERIMA_ITEM_COUNT),
    detectedDate,
    duplicateCount,
  };
}

export function normalizeTandaTerimaItems(rawItems: string[]): string[] {
  return rawItems
    .map((item) => item.replace(/\r\n|\r|\n/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((item) => item.length > 0)
    .map((item) => item.slice(0, VALIDATION_LIMITS.MAX_DO_LENGTH))
    .slice(0, VALIDATION_LIMITS.MAX_TANDA_TERIMA_ITEM_COUNT);
}

export function getNextTandaTerimaSjNoForDate(
  entries: Array<{ tanggal: string; no: number }>,
  tanggal: string
): number {
  const sameDate = entries.filter((e) => e.tanggal === tanggal);
  if (sameDate.length === 0) return 1;
  const maxNo = sameDate.reduce((max, item) => (item.no > max ? item.no : max), 0);
  return Math.min(maxNo + 1, VALIDATION_LIMITS.MAX_TANDA_TERIMA_SJ_NO);
}

export function sanitizeTandaTerimaSjPayload(
  ownerId: string,
  no: number,
  form: TandaTerimaSjFormState
): TandaTerimaSjPayload {
  if (!VALIDATION_LIMITS.ID_REGEX.test(ownerId) || ownerId.length > VALIDATION_LIMITS.MAX_ID_LENGTH) {
    throw new Error('Owner ID tidak valid.');
  }
  if (!VALIDATION_LIMITS.DATE_REGEX.test(form.tanggal)) {
    throw new Error('Format tanggal harus YYYY-MM-DD.');
  }

  const safeNo = Math.min(
    Math.max(Math.trunc(Number(no) || 1), 1),
    VALIDATION_LIMITS.MAX_TANDA_TERIMA_SJ_NO
  );

  const items = normalizeTandaTerimaItems(form.items);
  if (items.length === 0) {
    throw new Error('Masukkan minimal 1 nomor Surat Jalan.');
  }

  let itemsText = items.join('\n');
  if (itemsText.length > VALIDATION_LIMITS.MAX_TANDA_TERIMA_ITEMS_TEXT_LENGTH) {
    itemsText = itemsText.slice(0, VALIDATION_LIMITS.MAX_TANDA_TERIMA_ITEMS_TEXT_LENGTH).trim();
  }
  const finalItems = itemsText
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    ownerId,
    no: safeNo,
    tanggal: form.tanggal,
    itemsText,
    itemCount: finalItems.length,
    yangMenyerahkan: (form.yangMenyerahkan || '')
      .trim()
      .slice(0, VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH),
    security: (form.security || '')
      .trim()
      .slice(0, VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH),
    messengerDriver: (form.messengerDriver || '')
      .trim()
      .slice(0, VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH),
    yangMenerima: (form.yangMenerima || '')
      .trim()
      .slice(0, VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH),
    catatan: (form.catatan || '')
      .trim()
      .slice(0, VALIDATION_LIMITS.MAX_KETERANGAN_LENGTH),
  };
}

export function buildTandaTerimaSjId(uid: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const rand = Math.random().toString(36).slice(2, 8);
  return `ttsj_${safeUid}_${Date.now()}_${rand}`;
}

export function subscribeSharedTandaTerimaSj(
  onData: (entries: TandaTerimaSjEntry[]) => void,
  onError: (error: Error) => void
): () => void {
  const q = query(collection(db, COLLECTION_NAME));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: TandaTerimaSjEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdAtTs = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : undefined;
        const updatedAtTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : undefined;
        const itemsText = String(d.itemsText || '');
        const parsedItems = itemsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);

        return {
          id: docSnap.id,
          ownerId: String(d.ownerId || ''),
          no: Math.max(1, Math.trunc(Number(d.no) || 1)),
          tanggal: String(d.tanggal || ''),
          itemsText,
          itemCount: Number(d.itemCount || parsedItems.length),
          items: parsedItems,
          yangMenyerahkan: String(d.yangMenyerahkan || ''),
          security: String(d.security || ''),
          messengerDriver: String(d.messengerDriver || ''),
          yangMenerima: String(d.yangMenerima || ''),
          catatan: String(d.catatan || ''),
          createdAtMs: createdAtTs,
          updatedAtMs: updatedAtTs,
        };
      });

      items.sort((a, b) => {
        const dateCmp = b.tanggal.localeCompare(a.tanggal);
        if (dateCmp !== 0) return dateCmp;
        const noCmp = b.no - a.no;
        if (noCmp !== 0) return noCmp;
        return (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0);
      });

      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveTandaTerimaSjEntry(
  uid: string,
  form: TandaTerimaSjFormState,
  existingEntry?: TandaTerimaSjEntry | null
): Promise<string> {
  let assignedNo: number;

  if (existingEntry && !existingEntry.isLocal && existingEntry.tanggal === form.tanggal) {
    assignedNo = existingEntry.no;
  } else {
    try {
      const sameDateQ = query(
        collection(db, COLLECTION_NAME),
        where('tanggal', '==', form.tanggal)
      );
      const snap = await getDocs(sameDateQ);
      const existingForDate = snap.docs.map((docSnap) => ({
        tanggal: String(docSnap.data().tanggal || form.tanggal),
        no: Number(docSnap.data().no) || 0,
      }));
      assignedNo = getNextTandaTerimaSjNoForDate(existingForDate, form.tanggal);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
    }
  }

  const payload = sanitizeTandaTerimaSjPayload(uid, assignedNo, form);

  if (existingEntry && !existingEntry.isLocal) {
    const entryId = existingEntry.id;
    const docRef = doc(db, COLLECTION_NAME, entryId);
    try {
      const { ownerId: _omitOwner, ...updatableFields } = payload;
      await updateDoc(docRef, {
        ...updatableFields,
        updatedAt: serverTimestamp(),
      });
      return entryId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_NAME}/${entryId}`);
    }
  } else {
    const entryId = buildTandaTerimaSjId(uid);
    const docRef = doc(db, COLLECTION_NAME, entryId);
    try {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return entryId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${COLLECTION_NAME}/${entryId}`);
    }
  }
}

export async function deleteTandaTerimaSjEntry(entryId: string): Promise<void> {
  if (!VALIDATION_LIMITS.ID_REGEX.test(entryId)) {
    throw new Error('ID Surat Tanda Terima tidak valid.');
  }
  const docRef = doc(db, COLLECTION_NAME, entryId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTION_NAME}/${entryId}`);
  }
}

export function exportTandaTerimaSjCsv(entries: TandaTerimaSjEntry[]): void {
  const headers = [
    'No',
    'Tanggal',
    'Jumlah Surat Jalan',
    'Daftar Surat Jalan',
    'Yang Menyerahkan',
    'Security',
    'Messenger/Driver',
    'Yang Menerima',
    'Catatan',
  ];

  const ordered = [...entries].sort((a, b) => {
    const dateCmp = a.tanggal.localeCompare(b.tanggal);
    if (dateCmp !== 0) return dateCmp;
    return a.no - b.no;
  });

  const rows = ordered.map((item) => [
    item.no,
    formatCsvDateIndonesian(item.tanggal),
    item.itemCount,
    item.items.join('; '),
    item.yangMenyerahkan || '-',
    item.security || '-',
    item.messengerDriver || '-',
    item.yangMenerima || '-',
    item.catatan || '-',
  ]);

  downloadCsvFile(`tanda_terima_surat_jalan_${getLocalDateStamp()}.csv`, headers, rows);
}

export function exportTandaTerimaSjXlsx(entries: TandaTerimaSjEntry[]): void {
  const summaryHeaders = [
    'No',
    'Tanggal',
    'Jumlah Surat Jalan',
    'Daftar Surat Jalan',
    'Yang Menyerahkan',
    'Security',
    'Messenger/Driver',
    'Yang Menerima',
    'Catatan',
  ];

  const ordered = [...entries].sort((a, b) => {
    const dateCmp = a.tanggal.localeCompare(b.tanggal);
    if (dateCmp !== 0) return dateCmp;
    return a.no - b.no;
  });

  const summaryRows = ordered.map((item) => [
    item.no,
    formatCsvDateIndonesian(item.tanggal),
    item.itemCount,
    item.items.join('; '),
    item.yangMenyerahkan || '-',
    item.security || '-',
    item.messengerDriver || '-',
    item.yangMenerima || '-',
    item.catatan || '-',
  ]);

  const detailHeaders = ['No Tanda Terima', 'Tanggal', 'No Urut SJ', 'No Surat Jalan'];
  const detailRows: Array<Array<string | number>> = [];
  ordered.forEach((item) => {
    item.items.forEach((sj, idx) => {
      detailRows.push([item.no, formatCsvDateIndonesian(item.tanggal), idx + 1, sj]);
    });
  });

  downloadXlsxFile(`tanda_terima_surat_jalan_${getLocalDateStamp()}.xlsx`, [
    {
      sheetName: 'Ringkasan Tanda Terima',
      headers: summaryHeaders,
      rows: summaryRows,
      textColumnIndices: [1, 3],
    },
    {
      sheetName: 'Detail Surat Jalan',
      headers: detailHeaders,
      rows: detailRows,
      textColumnIndices: [1, 3],
    },
  ]);
}
