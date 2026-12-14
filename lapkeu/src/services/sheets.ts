import { Transaction } from '../types';
import { getAccessToken, invalidateAccessToken } from './gmail';

export const TARGET_DRIVE_FOLDER_ID = '1ItYeSt1Ot30yDH52C_53K_ERyKS-GHyV';
export const TARGET_SPREADSHEET_TITLE = 'laporan-keuangan-ident';
export const TARGET_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${TARGET_DRIVE_FOLDER_ID}`;

interface DriveFileItem {
  id: string;
  name: string;
  webViewLink?: string;
}

interface SpreadsheetMetadata {
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  sheets?: Array<{
    properties?: {
      title?: string;
    };
  }>;
}

const DEFAULT_HEADERS = [
  'ID',
  'Tanggal',
  'Jenis',
  'Kategori',
  'Keterangan',
  'Nominal',
  'Regu',
  'Anggota',
  'Waktu Catat',
];

let cachedSpreadsheetInfo: {
  id: string;
  url: string;
  sheetTitle: string;
} | null = null;

function handleGoogleAuthError(status: number): never | void {
  if (status === 401) {
    invalidateAccessToken();
    throw new Error('SESI_GOOGLE_KEDALUWARSA');
  }
}

async function parseGoogleError(response: Response, fallback: string): Promise<string> {
  try {
    const data = await response.json();
    if (data?.error?.message) {
      return data.error.message;
    }
  } catch {
    // ignore json parse failure
  }
  return `${fallback} (Kode ${response.status})`;
}

async function findOrCreateTargetSpreadsheet(
  accessToken: string
): Promise<{ id: string; url: string }> {
  if (cachedSpreadsheetInfo) {
    return { id: cachedSpreadsheetInfo.id, url: cachedSpreadsheetInfo.url };
  }

  const query = `'${TARGET_DRIVE_FOLDER_ID}' in parents and name = '${TARGET_SPREADSHEET_TITLE}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`;
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    query
  )}&fields=files(id,name,webViewLink)&supportsAllDrives=true&includeItemsFromAllDrives=true`;

  const searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  handleGoogleAuthError(searchRes.status);

  if (searchRes.ok) {
    const searchData = (await searchRes.json()) as { files?: DriveFileItem[] };
    const existing = searchData.files?.[0];
    if (existing?.id) {
      return {
        id: existing.id,
        url:
          existing.webViewLink ||
          `https://docs.google.com/spreadsheets/d/${existing.id}/edit`,
      };
    }
  } else if (searchRes.status === 403) {
    throw new Error(
      'Akses Google Drive / Sheets ditolak. Pastikan Anda memberi izin akses Drive & Sheets saat Sign in with Google.'
    );
  } else {
    throw new Error(
      await parseGoogleError(searchRes, 'Gagal mencari spreadsheet di folder Google Drive')
    );
  }

  // Create spreadsheet inside target Drive folder if not yet present
  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: TARGET_SPREADSHEET_TITLE,
        mimeType: 'application/vnd.google-apps.spreadsheet',
        parents: [TARGET_DRIVE_FOLDER_ID],
      }),
    }
  );

  handleGoogleAuthError(createRes.status);

  if (!createRes.ok) {
    throw new Error(
      await parseGoogleError(
        createRes,
        `Gagal membuat spreadsheet "${TARGET_SPREADSHEET_TITLE}" di folder tujuan`
      )
    );
  }

  const created = (await createRes.json()) as DriveFileItem;
  return {
    id: created.id,
    url:
      created.webViewLink ||
      `https://docs.google.com/spreadsheets/d/${created.id}/edit`,
  };
}

function buildDefaultRow(tx: Transaction): (string | number)[] {
  const catLabel =
    tx.category === 'Lainnya' && tx.customCategory
      ? `Lainnya (${tx.customCategory})`
      : tx.category;

  return [
    tx.id,
    tx.date,
    tx.type === 'expense' ? 'Pengeluaran' : 'Pemasukan',
    catLabel,
    tx.note,
    tx.amount,
    tx.squadName || '-',
    tx.memberName || '-',
    new Date(tx.createdAt).toLocaleString('id-ID'),
  ];
}

function mapTransactionToExistingHeaders(
  headers: string[],
  tx: Transaction
): (string | number)[] | null {
  const catLabel =
    tx.category === 'Lainnya' && tx.customCategory
      ? `Lainnya (${tx.customCategory})`
      : tx.category;

  let matchedCount = 0;
  const row = headers.map((rawHeader) => {
    const h = String(rawHeader || '').trim().toLowerCase();
    if (!h) return '';

    if (h === 'id' || h === 'row id' || h.includes('id transaksi')) {
      matchedCount++;
      return tx.id;
    }
    if (h.includes('tanggal') || h === 'tgl' || h.includes('date')) {
      matchedCount++;
      return tx.date;
    }
    if (h.includes('jenis') || h.includes('tipe') || h === 'type') {
      matchedCount++;
      return tx.type === 'expense' ? 'Pengeluaran' : 'Pemasukan';
    }
    if (h.includes('kategori') || h.includes('category')) {
      matchedCount++;
      return catLabel;
    }
    if (
      h.includes('keterangan') ||
      h.includes('catatan') ||
      h.includes('note') ||
      h.includes('deskripsi') ||
      h.includes('uraian')
    ) {
      matchedCount++;
      return tx.note;
    }
    if (
      h.includes('nominal') ||
      h.includes('jumlah') ||
      h.includes('amount') ||
      h.includes('harga') ||
      h.includes('total') ||
      h.includes('nilai')
    ) {
      matchedCount++;
      return tx.amount;
    }
    if (h.includes('regu') || h.includes('tim') || h.includes('squad')) {
      matchedCount++;
      return tx.squadName || '-';
    }
    if (
      h.includes('anggota') ||
      h.includes('penanggung jawab') ||
      h.includes('member') ||
      h.includes('nama') ||
      h.includes('pic') ||
      h.includes('staf')
    ) {
      matchedCount++;
      return tx.memberName || '-';
    }
    if (h.includes('waktu') || h.includes('created') || h.includes('timestamp')) {
      matchedCount++;
      return new Date(tx.createdAt).toLocaleString('id-ID');
    }
    if (h.includes('bukti') || h.includes('foto') || h.includes('proof')) {
      matchedCount++;
      return tx.proofImage ? 'Terlampir di aplikasi' : '-';
    }
    return '';
  });

  return matchedCount >= 2 ? row : null;
}

export async function appendTransactionToSheet(
  tx: Transaction
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; sheetTitle: string }> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error('SESI_GOOGLE_KOSONG');
  }

  let { id: spreadsheetId, url: spreadsheetUrl } =
    await findOrCreateTargetSpreadsheet(accessToken);

  // Fetch actual sheet tab title (never hardcode "Sheet1")
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetUrl,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (metaRes.status === 404) {
    cachedSpreadsheetInfo = null;
    const refetched = await findOrCreateTargetSpreadsheet(accessToken);
    spreadsheetId = refetched.id;
    spreadsheetUrl = refetched.url;
  } else {
    handleGoogleAuthError(metaRes.status);
    if (!metaRes.ok) {
      throw new Error(
        await parseGoogleError(metaRes, 'Gagal membaca metadata spreadsheet')
      );
    }
  }

  const metaData = metaRes.ok ? ((await metaRes.json()) as SpreadsheetMetadata) : null;
  const sheetTitle = metaData?.sheets?.[0]?.properties?.title || 'Sheet1';
  if (metaData?.spreadsheetUrl) {
    spreadsheetUrl = metaData.spreadsheetUrl;
  }

  cachedSpreadsheetInfo = { id: spreadsheetId, url: spreadsheetUrl, sheetTitle };

  const escapedTitle = `'${sheetTitle.replace(/'/g, "''")}'`;

  // Check row 1 headers
  const headerRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `${escapedTitle}!A1:Z1`
    )}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  handleGoogleAuthError(headerRes.status);

  let rowValues: (string | number)[] = buildDefaultRow(tx);

  if (headerRes.ok) {
    const headerData = (await headerRes.json()) as { values?: string[][] };
    const existingHeaders = headerData.values?.[0];

    if (!existingHeaders || existingHeaders.length === 0) {
      // Initialize header row on empty sheet
      const initHeaderRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
          `${escapedTitle}!A1:I1`
        )}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            values: [DEFAULT_HEADERS],
          }),
        }
      );

      handleGoogleAuthError(initHeaderRes.status);
      if (!initHeaderRes.ok) {
        throw new Error(
          await parseGoogleError(initHeaderRes, 'Gagal membuat header kolom pada spreadsheet')
        );
      }
    } else {
      const mapped = mapTransactionToExistingHeaders(existingHeaders, tx);
      if (mapped) {
        rowValues = mapped;
      }
    }
  }

  const appendRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `${escapedTitle}!A1`
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [rowValues],
      }),
    }
  );

  handleGoogleAuthError(appendRes.status);

  if (!appendRes.ok) {
    throw new Error(
      await parseGoogleError(
        appendRes,
        `Gagal menambahkan transaksi ke spreadsheet "${TARGET_SPREADSHEET_TITLE}"`
      )
    );
  }

  return { spreadsheetId, spreadsheetUrl, sheetTitle };
}
