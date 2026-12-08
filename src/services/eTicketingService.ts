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
  E_TICKETING_CATEGORIES,
  E_TICKETING_PARAF_TYPES,
  ETicketingEntry,
  ETicketingFormState,
  ETicketingParafType,
  ETicketingPayload,
  VALIDATION_LIMITS,
} from '../types/delivery';
import {
  downloadCsvFile,
  downloadXlsxFile,
  formatCsvDateIndonesian,
  getLocalDateStamp,
} from '../utils/csvExport';
import { handleFirestoreError, OperationType } from './deliveryService';

const COLLECTION_NAME = 'e_ticketing';

export function getNextETicketingNoForDate(
  entries: Array<{ tanggal: string; no: number }>,
  tanggal: string
): number {
  const sameDate = entries.filter((e) => e.tanggal === tanggal);
  if (sameDate.length === 0) return 1;
  const maxNo = sameDate.reduce((max, item) => (item.no > max ? item.no : max), 0);
  return Math.min(maxNo + 1, VALIDATION_LIMITS.MAX_E_TICKETING_NO);
}

function sanitizeParafType(val: string, fallback: ETicketingParafType): ETicketingParafType {
  return (E_TICKETING_PARAF_TYPES as readonly string[]).includes(val)
    ? (val as ETicketingParafType)
    : fallback;
}

export function sanitizeETicketingPayload(
  ownerId: string,
  no: number,
  form: ETicketingFormState
): ETicketingPayload {
  if (!VALIDATION_LIMITS.ID_REGEX.test(ownerId) || ownerId.length > VALIDATION_LIMITS.MAX_ID_LENGTH) {
    throw new Error('Owner ID tidak valid.');
  }
  if (!VALIDATION_LIMITS.DATE_REGEX.test(form.tanggal)) {
    throw new Error('Format tanggal harus YYYY-MM-DD.');
  }
  if (!(E_TICKETING_CATEGORIES as readonly string[]).includes(form.category)) {
    throw new Error('Kategori e-Ticketing tidak valid.');
  }

  const requested = form.requested.trim().slice(0, VALIDATION_LIMITS.MAX_E_TICKETING_REQUESTED_LENGTH);
  if (!requested) {
    throw new Error('Kolom Requested wajib diisi.');
  }

  const company = form.company.trim().slice(0, VALIDATION_LIMITS.MAX_E_TICKETING_COMPANY_LENGTH);
  if (!company) {
    throw new Error('Kolom Company wajib diisi.');
  }

  const purposeReason = form.purposeReason
    .trim()
    .slice(0, VALIDATION_LIMITS.MAX_E_TICKETING_PURPOSE_LENGTH);
  if (!purposeReason) {
    throw new Error('Purpose / Reason wajib diisi.');
  }

  const requestedBy = form.requestedBy
    .trim()
    .slice(0, VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH);
  if (!requestedBy) {
    throw new Error('Nama Requested by wajib diisi.');
  }

  const approvedBy = form.approvedBy
    .trim()
    .slice(0, VALIDATION_LIMITS.MAX_PENANDATANGAN_LENGTH);
  if (!approvedBy) {
    throw new Error('Nama Approved by wajib diisi.');
  }

  const safeNo = Math.min(
    Math.max(Math.trunc(Number(no) || 1), 1),
    VALIDATION_LIMITS.MAX_E_TICKETING_NO
  );

  const requestedParafType = sanitizeParafType(form.requestedParafType, 'preset_ricky');
  const approvedParafType = sanitizeParafType(form.approvedParafType, 'preset_sumaryo');

  return {
    ownerId,
    no: safeNo,
    documentNo: (form.documentNo || '')
      .trim()
      .slice(0, VALIDATION_LIMITS.MAX_E_TICKETING_DOC_NO_LENGTH),
    category: form.category,
    modulName:
      form.category === 'Modul'
        ? (form.modulName || '').trim().slice(0, VALIDATION_LIMITS.MAX_E_TICKETING_MODUL_LENGTH)
        : '',
    tanggal: form.tanggal,
    requested,
    company,
    purposeReason,
    notes: (form.notes || '').trim().slice(0, VALIDATION_LIMITS.MAX_E_TICKETING_NOTES_LENGTH),
    requestedBy,
    requestedParafType,
    requestedParafPath:
      requestedParafType === 'custom'
        ? (form.requestedParafPath || '')
            .trim()
            .slice(0, VALIDATION_LIMITS.MAX_E_TICKETING_PARAF_PATH_LENGTH)
        : '',
    approvedBy,
    approvedParafType,
    approvedParafPath:
      approvedParafType === 'custom'
        ? (form.approvedParafPath || '')
            .trim()
            .slice(0, VALIDATION_LIMITS.MAX_E_TICKETING_PARAF_PATH_LENGTH)
        : '',
  };
}

export function buildETicketingId(uid: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const rand = Math.random().toString(36).slice(2, 8);
  return `etick_${safeUid}_${Date.now()}_${rand}`;
}

export function subscribeSharedETicketing(
  onData: (entries: ETicketingEntry[]) => void,
  onError: (error: Error) => void
): () => void {
  const q = query(collection(db, COLLECTION_NAME));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ETicketingEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdAtTs = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : undefined;
        const updatedAtTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : undefined;

        const category = (E_TICKETING_CATEGORIES as readonly string[]).includes(String(d.category))
          ? (String(d.category) as ETicketingEntry['category'])
          : 'General';

        return {
          id: docSnap.id,
          ownerId: String(d.ownerId || ''),
          no: Math.max(1, Math.trunc(Number(d.no) || 1)),
          documentNo: String(d.documentNo || ''),
          category,
          modulName: String(d.modulName || ''),
          tanggal: String(d.tanggal || ''),
          requested: String(d.requested || 'Finished Good'),
          company: String(d.company || 'Fumira'),
          purposeReason: String(d.purposeReason || ''),
          notes: String(d.notes || ''),
          requestedBy: String(d.requestedBy || 'Ricky Steven'),
          requestedParafType: sanitizeParafType(String(d.requestedParafType || ''), 'preset_ricky'),
          requestedParafPath: String(d.requestedParafPath || ''),
          approvedBy: String(d.approvedBy || 'Sumaryo'),
          approvedParafType: sanitizeParafType(String(d.approvedParafType || ''), 'preset_sumaryo'),
          approvedParafPath: String(d.approvedParafPath || ''),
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

export async function saveETicketingEntry(
  uid: string,
  form: ETicketingFormState,
  existingEntry?: ETicketingEntry | null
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
      assignedNo = getNextETicketingNoForDate(existingForDate, form.tanggal);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
    }
  }

  const payload = sanitizeETicketingPayload(uid, assignedNo, form);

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
    const entryId = buildETicketingId(uid);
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

export async function deleteETicketingEntry(entryId: string): Promise<void> {
  if (!VALIDATION_LIMITS.ID_REGEX.test(entryId)) {
    throw new Error('ID e-Ticketing tidak valid.');
  }
  const docRef = doc(db, COLLECTION_NAME, entryId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTION_NAME}/${entryId}`);
  }
}

export function exportETicketingCsv(entries: ETicketingEntry[]): void {
  const headers = [
    'No',
    'Document No',
    'Category',
    'Modul',
    'Date',
    'Requested',
    'Company',
    'Purpose / Reason',
    'Notes',
    'Requested by',
    'Approved by',
  ];

  const ordered = [...entries].sort((a, b) => {
    const dateCmp = a.tanggal.localeCompare(b.tanggal);
    if (dateCmp !== 0) return dateCmp;
    return a.no - b.no;
  });

  const rows = ordered.map((item) => [
    item.no,
    item.documentNo || '-',
    item.category,
    item.category === 'Modul' ? item.modulName || '-' : '-',
    formatCsvDateIndonesian(item.tanggal),
    item.requested,
    item.company,
    item.purposeReason,
    item.notes || '-',
    item.requestedBy,
    item.approvedBy,
  ]);

  downloadCsvFile(`e_ticketing_${getLocalDateStamp()}.csv`, headers, rows);
}

export function exportETicketingXlsx(entries: ETicketingEntry[]): void {
  const headers = [
    'No',
    'Document No',
    'Category',
    'Modul',
    'Date',
    'Requested',
    'Company',
    'Purpose / Reason',
    'Notes',
    'Requested by',
    'Approved by',
  ];

  const ordered = [...entries].sort((a, b) => {
    const dateCmp = a.tanggal.localeCompare(b.tanggal);
    if (dateCmp !== 0) return dateCmp;
    return a.no - b.no;
  });

  const rows = ordered.map((item) => [
    item.no,
    item.documentNo || '-',
    item.category,
    item.category === 'Modul' ? item.modulName || '-' : '-',
    formatCsvDateIndonesian(item.tanggal),
    item.requested,
    item.company,
    item.purposeReason,
    item.notes || '-',
    item.requestedBy,
    item.approvedBy,
  ]);

  downloadXlsxFile(`e_ticketing_${getLocalDateStamp()}.xlsx`, [
    {
      sheetName: 'e-Ticketing',
      headers,
      rows,
      textColumnIndices: [1, 4],
    },
  ]);
}
