import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { Transaction, formatRupiah, formatShortDateIndo } from '../types';

export const GMAIL_RECIPIENT = 'identbekasi@gmail.com';

export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.file',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

// Flag to indicate if we are in the middle of a sign-in flow.
let isSigningIn = false;
// Cache the access token in memory ONLY (never stored in localStorage/sessionStorage).
let cachedAccessToken: string | null = null;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

// Must be called from a button click or user interaction
export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gagal mendapatkan akses token Google dari akun Google Anda.');
    }

    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const invalidateAccessToken = () => {
  cachedAccessToken = null;
};

export const logoutGoogle = async () => {
  await auth.signOut();
  cachedAccessToken = null;
};

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function utf8ToBase64Url(str: string): string {
  return utf8ToBase64(str)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function encodeMimeSubject(subject: string): string {
  return `=?UTF-8?B?${utf8ToBase64(subject)}?=`;
}

export function formatExpenseEmailSubject(
  tx: Pick<Transaction, 'amount' | 'note' | 'category' | 'customCategory'>
): string {
  const catLabel =
    tx.category === 'Lainnya' && tx.customCategory
      ? `${tx.category} (${tx.customCategory})`
      : tx.category;
  return `[Keuangan Ident] Pengeluaran ${formatRupiah(tx.amount)} - ${tx.note} (${catLabel})`;
}

export function formatExpenseEmailBody(
  tx: Omit<Transaction, 'id' | 'createdAt'>
): string {
  const catLabel =
    tx.category === 'Lainnya' && tx.customCategory
      ? `Lainnya (${tx.customCategory})`
      : tx.category;

  const lines = [
    'CATATAN PENGELUARAN - KEUANGAN IDENT',
    '========================================',
    '',
    `Jenis Transaksi  : Pengeluaran`,
    `Tanggal          : ${formatShortDateIndo(tx.date)} (${tx.date})`,
    `Nominal          : ${formatRupiah(tx.amount)}`,
    `Kategori         : ${catLabel}`,
    `Keterangan       : ${tx.note}`,
    `Regu / Tim       : ${tx.squadName || '-'}`,
    `Penanggung Jawab : ${tx.memberName || '-'}`,
    `Foto Bukti       : ${tx.proofImage ? 'Terlampir pada email ini' : 'Tidak ada lampiran'}`,
    '',
    '----------------------------------------',
    'Dikirim dari aplikasi Keuangan Ident.',
  ];

  return lines.join('\r\n');
}

function buildExpenseMimeMessage(
  tx: Omit<Transaction, 'id' | 'createdAt'>,
  recipient: string
): string {
  const subject = encodeMimeSubject(formatExpenseEmailSubject(tx));
  const bodyText = formatExpenseEmailBody(tx);

  const imageMatch = tx.proofImage?.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);

  if (imageMatch) {
    const mimeType = imageMatch[1];
    const base64Data = imageMatch[2];
    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
    const boundary = `keuangan_ident_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const wrappedImageBase64 = base64Data.match(/.{1,76}/g)?.join('\r\n') || base64Data;

    return [
      `To: ${recipient}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      utf8ToBase64(bodyText).match(/.{1,76}/g)?.join('\r\n') || '',
      '',
      `--${boundary}`,
      `Content-Type: ${mimeType}; name="bukti-pengeluaran-${tx.date}.${ext}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="bukti-pengeluaran-${tx.date}.${ext}"`,
      '',
      wrappedImageBase64,
      '',
      `--${boundary}--`,
    ].join('\r\n');
  }

  return [
    `To: ${recipient}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    utf8ToBase64(bodyText).match(/.{1,76}/g)?.join('\r\n') || '',
  ].join('\r\n');
}

export async function sendExpenseNoteToGmail(
  tx: Omit<Transaction, 'id' | 'createdAt'>,
  recipient: string = GMAIL_RECIPIENT
): Promise<{ messageId: string }> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error('SESI_GMAIL_KOSONG');
  }

  const mimeMessage = buildExpenseMimeMessage(tx, recipient);
  const raw = utf8ToBase64Url(mimeMessage);

  const response = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (response.status === 401 || response.status === 403) {
    cachedAccessToken = null;
    throw new Error('SESI_GMAIL_KEDALUWARSA');
  }

  if (!response.ok) {
    let errorMsg = `Gagal mengirim email (Kode ${response.status})`;
    try {
      const data = await response.json();
      if (data?.error?.message) {
        errorMsg = data.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(errorMsg);
  }

  const data = await response.json();
  return { messageId: data.id || 'sent' };
}
