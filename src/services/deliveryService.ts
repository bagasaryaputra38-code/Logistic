import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  DeliveryFormState,
  DeliveryReport,
  DeliveryReportPayload,
  VALIDATION_LIMITS,
} from '../types/delivery';
import {
  compareReportsNewestFirst,
  INITIAL_NOV_19_SAMPLE,
  isEndOfMonthDate,
  roundTon,
} from '../utils/deliveryCalculations';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const COLLECTION_NAME = 'delivery_reports';

function clampDaily(n: number): number {
  const rounded = roundTon(Number(n) || 0);
  return Math.min(Math.max(rounded, 0), VALIDATION_LIMITS.MAX_DAILY_TON);
}

function clampMtd(n: number): number {
  const rounded = roundTon(Number(n) || 0);
  return Math.min(Math.max(rounded, 0), VALIDATION_LIMITS.MAX_MTD_TON);
}

export function sanitizeDeliveryPayload(
  ownerId: string,
  form: DeliveryFormState
): DeliveryReportPayload {
  if (!VALIDATION_LIMITS.ID_REGEX.test(ownerId) || ownerId.length > VALIDATION_LIMITS.MAX_ID_LENGTH) {
    throw new Error('Owner ID tidak valid.');
  }
  if (!VALIDATION_LIMITS.DATE_REGEX.test(form.date)) {
    throw new Error('Format tanggal harus YYYY-MM-DD.');
  }
  const monthKey = form.date.slice(0, 7);
  if (!VALIDATION_LIMITS.MONTH_REGEX.test(monthKey)) {
    throw new Error('Format bulan tidak valid.');
  }

  return {
    ownerId,
    date: form.date,
    monthKey,
    dailyJktTotal: clampDaily(form.dailyJktTotal),
    dailySmgTotal: clampDaily(form.dailySmgTotal),
    jktProjectForming: clampDaily(form.jktProjectForming),
    jktIndustri: clampDaily(form.jktIndustri),
    jktIsbsRitel: clampDaily(form.jktIsbsRitel),
    jktOthers: clampDaily(form.jktOthers),
    smgProjectForming: clampDaily(form.smgProjectForming),
    smgIndustri: clampDaily(form.smgIndustri),
    smgIsbsRitel: clampDaily(form.smgIsbsRitel),
    smgOthers: clampDaily(form.smgOthers),
    mtdMode: form.mtdMode === 'manual' ? 'manual' : 'auto',
    mtdJktProjectForming: clampMtd(form.mtdJktProjectForming),
    mtdJktIndustri: clampMtd(form.mtdJktIndustri),
    mtdJktIsbsRitel: clampMtd(form.mtdJktIsbsRitel),
    mtdJktOthers: clampMtd(form.mtdJktOthers),
    mtdSmgProjectForming: clampMtd(form.mtdSmgProjectForming),
    mtdSmgIndustri: clampMtd(form.mtdSmgIndustri),
    mtdSmgIsbsRitel: clampMtd(form.mtdSmgIsbsRitel),
    mtdSmgOthers: clampMtd(form.mtdSmgOthers),
    mtdJktTotal: clampMtd(form.mtdJktTotal),
    mtdSmgTotal: clampMtd(form.mtdSmgTotal),
    mtdCombinedTotal: clampMtd(form.mtdCombinedTotal),
    notes: (form.notes || '').trim().slice(0, VALIDATION_LIMITS.MAX_NOTES_LENGTH),
    isBackDate: isEndOfMonthDate(form.date) ? Boolean(form.isBackDate) : false,
  };
}

export function buildSharedReportId(date: string): string {
  const safeDate = date.replace(/[^0-9-]/g, '').slice(0, 10);
  return `shared_${safeDate}`;
}

export function buildBackDateReportId(date: string): string {
  const safeDate = date.replace(/[^0-9-]/g, '').slice(0, 10);
  const rand = Math.random().toString(36).slice(2, 6);
  return `shared_${safeDate}_bd_${Date.now()}_${rand}`;
}

export function subscribeSharedReports(
  onData: (reports: DeliveryReport[]) => void,
  onError: (error: Error) => void
): () => void {
  const q = query(collection(db, COLLECTION_NAME));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: DeliveryReport[] = [];

      snapshot.docs.forEach((docSnap) => {
        const d = docSnap.data();
        const createdAtTs = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : undefined;
        const updatedAtTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : undefined;

        const jktProjectForming = Number(d.jktProjectForming || 0);
        const jktIndustri = Number(d.jktIndustri || 0);
        const jktIsbsRitel = Number(d.jktIsbsRitel || 0);
        const jktOthers = Number(d.jktOthers || 0);
        const smgProjectForming = Number(d.smgProjectForming || 0);
        const smgIndustri = Number(d.smgIndustri || 0);
        const smgIsbsRitel = Number(d.smgIsbsRitel || 0);
        const smgOthers = Number(d.smgOthers || 0);

        const mtdJktTotal = Number(d.mtdJktTotal || 0);
        const mtdSmgTotal = Number(d.mtdSmgTotal || 0);

        const dailyJktTotal =
          d.dailyJktTotal !== undefined
            ? Number(d.dailyJktTotal)
            : roundTon(jktProjectForming + jktIndustri + jktIsbsRitel + jktOthers);
        const dailySmgTotal =
          d.dailySmgTotal !== undefined
            ? Number(d.dailySmgTotal)
            : roundTon(smgProjectForming + smgIndustri + smgIsbsRitel + smgOthers);
        const mtdCombinedTotal =
          d.mtdCombinedTotal !== undefined
            ? Number(d.mtdCombinedTotal)
            : roundTon(mtdJktTotal + mtdSmgTotal);

        items.push({
          id: docSnap.id,
          ownerId: String(d.ownerId || ''),
          date: String(d.date || ''),
          monthKey: String(d.monthKey || ''),
          dailyJktTotal,
          dailySmgTotal,
          jktProjectForming,
          jktIndustri,
          jktIsbsRitel,
          jktOthers,
          smgProjectForming,
          smgIndustri,
          smgIsbsRitel,
          smgOthers,
          mtdMode: d.mtdMode === 'manual' ? 'manual' : 'auto',
          mtdJktProjectForming: Number(d.mtdJktProjectForming || 0),
          mtdJktIndustri: Number(d.mtdJktIndustri || 0),
          mtdJktIsbsRitel: Number(d.mtdJktIsbsRitel || 0),
          mtdJktOthers: Number(d.mtdJktOthers || 0),
          mtdSmgProjectForming: Number(d.mtdSmgProjectForming || 0),
          mtdSmgIndustri: Number(d.mtdSmgIndustri || 0),
          mtdSmgIsbsRitel: Number(d.mtdSmgIsbsRitel || 0),
          mtdSmgOthers: Number(d.mtdSmgOthers || 0),
          mtdJktTotal,
          mtdSmgTotal,
          mtdCombinedTotal,
          notes: String(d.notes || ''),
          isBackDate: Boolean(d.isBackDate),
          createdAtMs: createdAtTs,
          updatedAtMs: updatedAtTs,
        });
      });

      items.sort(compareReportsNewestFirst);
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

export async function saveDeliveryReport(
  uid: string,
  form: DeliveryFormState
): Promise<string> {
  const payload = sanitizeDeliveryPayload(uid, form);
  const baseId = buildSharedReportId(payload.date);
  const baseDocRef = doc(db, COLLECTION_NAME, baseId);
  const endOfMonth = isEndOfMonthDate(payload.date);

  let existingCount = 0;
  let baseExists = false;
  try {
    const [baseSnap, sameDateSnap] = await Promise.all([
      getDoc(baseDocRef),
      getDocs(query(collection(db, COLLECTION_NAME), where('date', '==', payload.date))),
    ]);
    baseExists = baseSnap.exists();
    existingCount = sameDateSnap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${COLLECTION_NAME}/${baseId}`);
  }

  const hasExistingOnDate = baseExists || existingCount > 0;
  if (hasExistingOnDate && !endOfMonth) {
    throw new Error(
      `Laporan tanggal ${payload.date} sudah bersifat final dan tidak dapat diedit atau ditimpa.`
    );
  }

  const targetId = baseExists ? buildBackDateReportId(payload.date) : baseId;
  const docRef = doc(db, COLLECTION_NAME, targetId);
  const finalPayload: DeliveryReportPayload = {
    ...payload,
    isBackDate: endOfMonth ? (hasExistingOnDate ? true : Boolean(payload.isBackDate)) : false,
  };

  try {
    await setDoc(docRef, {
      ...finalPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return targetId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTION_NAME}/${targetId}`);
  }
}

export async function deleteDeliveryReport(reportId: string): Promise<void> {
  if (!VALIDATION_LIMITS.ID_REGEX.test(reportId) || reportId.length > VALIDATION_LIMITS.MAX_ID_LENGTH) {
    throw new Error('ID laporan delivery tidak valid.');
  }
  const docRef = doc(db, COLLECTION_NAME, reportId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTION_NAME}/${reportId}`);
  }
}

export async function updateDeliveryReportDate(
  uid: string,
  report: DeliveryReport,
  newDate: string
): Promise<string> {
  if (!VALIDATION_LIMITS.ID_REGEX.test(uid) || uid.length > VALIDATION_LIMITS.MAX_ID_LENGTH) {
    throw new Error('UID pengguna tidak valid.');
  }
  if (!VALIDATION_LIMITS.ID_REGEX.test(report.id) || report.id.length > VALIDATION_LIMITS.MAX_ID_LENGTH) {
    throw new Error('ID laporan delivery tidak valid.');
  }
  if (!VALIDATION_LIMITS.DATE_REGEX.test(newDate)) {
    throw new Error('Format tanggal baru harus YYYY-MM-DD.');
  }

  const newMonthKey = newDate.slice(0, 7);
  if (!VALIDATION_LIMITS.MONTH_REGEX.test(newMonthKey)) {
    throw new Error('Format bulan tidak valid.');
  }

  if (newDate === report.date) {
    return report.id;
  }

  const baseId = buildSharedReportId(newDate);
  const baseDocRef = doc(db, COLLECTION_NAME, baseId);
  const endOfMonth = isEndOfMonthDate(newDate);

  let baseConflict = false;
  let dateConflict = false;
  try {
    const [baseSnap, sameDateSnap] = await Promise.all([
      getDoc(baseDocRef),
      getDocs(query(collection(db, COLLECTION_NAME), where('date', '==', newDate))),
    ]);

    baseConflict = baseSnap.exists() && baseSnap.id !== report.id;
    dateConflict = sameDateSnap.docs.some((d) => d.id !== report.id);

    if (!endOfMonth && (baseConflict || dateConflict)) {
      throw new Error(
        `Laporan tanggal ${newDate} sudah ada. Pilih tanggal lain atau hapus laporan tanggal tersebut terlebih dahulu.`
      );
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('sudah ada')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `${COLLECTION_NAME}/${baseId}`);
  }

  const hasOtherOnTargetDate = baseConflict || dateConflict;
  const nextIsBackDate = endOfMonth
    ? hasOtherOnTargetDate
      ? true
      : Boolean(report.isBackDate)
    : false;

  const targetId = baseConflict ? buildBackDateReportId(newDate) : baseId;
  const targetDocRef = doc(db, COLLECTION_NAME, targetId);

  if (targetId === report.id) {
    try {
      await updateDoc(doc(db, COLLECTION_NAME, report.id), {
        date: newDate,
        monthKey: newMonthKey,
        isBackDate: nextIsBackDate,
        updatedAt: serverTimestamp(),
      });
      return report.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_NAME}/${report.id}`);
    }
  }

  const payload = sanitizeDeliveryPayload(uid, {
    date: newDate,
    dailyJktTotal: report.dailyJktTotal,
    dailySmgTotal: report.dailySmgTotal,
    jktProjectForming: report.jktProjectForming,
    jktIndustri: report.jktIndustri,
    jktIsbsRitel: report.jktIsbsRitel,
    jktOthers: report.jktOthers,
    smgProjectForming: report.smgProjectForming,
    smgIndustri: report.smgIndustri,
    smgIsbsRitel: report.smgIsbsRitel,
    smgOthers: report.smgOthers,
    mtdMode: report.mtdMode,
    mtdJktProjectForming: report.mtdJktProjectForming,
    mtdJktIndustri: report.mtdJktIndustri,
    mtdJktIsbsRitel: report.mtdJktIsbsRitel,
    mtdJktOthers: report.mtdJktOthers,
    mtdSmgProjectForming: report.mtdSmgProjectForming,
    mtdSmgIndustri: report.mtdSmgIndustri,
    mtdSmgIsbsRitel: report.mtdSmgIsbsRitel,
    mtdSmgOthers: report.mtdSmgOthers,
    mtdJktTotal: report.mtdJktTotal,
    mtdSmgTotal: report.mtdSmgTotal,
    mtdCombinedTotal: report.mtdCombinedTotal,
    notes: report.notes,
    isBackDate: nextIsBackDate,
  });

  const batch = writeBatch(db);
  batch.set(targetDocRef, {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, COLLECTION_NAME, report.id));

  try {
    await batch.commit();
    return targetId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTION_NAME}/${targetId}`);
  }
}

export async function seedNov19ReportForUser(uid: string): Promise<string> {
  const s = INITIAL_NOV_19_SAMPLE;
  return saveDeliveryReport(uid, {
    date: s.date,
    dailyJktTotal: s.dailyJktTotal,
    dailySmgTotal: s.dailySmgTotal,
    jktProjectForming: s.jktProjectForming,
    jktIndustri: s.jktIndustri,
    jktIsbsRitel: s.jktIsbsRitel,
    jktOthers: s.jktOthers,
    smgProjectForming: s.smgProjectForming,
    smgIndustri: s.smgIndustri,
    smgIsbsRitel: s.smgIsbsRitel,
    smgOthers: s.smgOthers,
    mtdMode: s.mtdMode,
    mtdJktProjectForming: s.mtdJktProjectForming,
    mtdJktIndustri: s.mtdJktIndustri,
    mtdJktIsbsRitel: s.mtdJktIsbsRitel,
    mtdJktOthers: s.mtdJktOthers,
    mtdSmgProjectForming: s.mtdSmgProjectForming,
    mtdSmgIndustri: s.mtdSmgIndustri,
    mtdSmgIsbsRitel: s.mtdSmgIsbsRitel,
    mtdSmgOthers: s.mtdSmgOthers,
    mtdJktTotal: s.mtdJktTotal,
    mtdSmgTotal: s.mtdSmgTotal,
    mtdCombinedTotal: s.mtdCombinedTotal,
    notes: s.notes,
  });
}
