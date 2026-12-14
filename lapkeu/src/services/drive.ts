import { getAccessToken, googleSignIn, invalidateAccessToken } from './gmail';
import { TARGET_DRIVE_FOLDER_ID } from './sheets';

export interface UploadedDriveFile {
  id: string;
  name: string;
  webViewLink: string;
}

export async function uploadProjectZipToDrive(): Promise<UploadedDriveFile> {
  let accessToken = await getAccessToken();
  if (!accessToken) {
    const signInRes = await googleSignIn();
    accessToken = signInRes.accessToken;
  }

  const zipResponse = await fetch('/kupit-project.zip');
  if (!zipResponse.ok) {
    throw new Error('Berkas ZIP kode proyek tidak ditemukan.');
  }
  const zipBlob = await zipResponse.blob();

  const fileName = `keuangan-ident-source-code-${new Date().toISOString().slice(0, 10)}.zip`;
  const metadata = {
    name: fileName,
    mimeType: 'application/zip',
    parents: [TARGET_DRIVE_FOLDER_ID],
  };

  const formData = new FormData();
  formData.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  formData.append('file', zipBlob, fileName);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    }
  );

  if (uploadRes.status === 401) {
    invalidateAccessToken();
    throw new Error('Sesi Google berakhir. Silakan klik Upload ke Google Drive lagi untuk login ulang.');
  }

  if (!uploadRes.ok) {
    let errMsg = `Gagal mengunggah ke Google Drive (Kode ${uploadRes.status})`;
    try {
      const errData = await uploadRes.json();
      if (errData?.error?.message) {
        errMsg = errData.error.message;
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(errMsg);
  }

  const data = (await uploadRes.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
  };

  return {
    id: data.id,
    name: data.name || fileName,
    webViewLink:
      data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}
