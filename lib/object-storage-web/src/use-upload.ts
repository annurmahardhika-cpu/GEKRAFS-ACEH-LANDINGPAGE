import { useCallback, useState } from 'react';
import type { UppyFile } from '@uppy/core';

interface UploadMetadata {
  name: string;
  size: number;
  contentType: string;
}

interface UploadResponse {
  uploadURL: string;
  objectPath: string;
  metadata: UploadMetadata;
}

interface UseUploadOptions {
  /** Base path where object storage routes are mounted (default: "/api/storage") */
  basePath?: string;
  onSuccess?: (response: UploadResponse) => void;
  onError?: (error: Error) => void;
}

type UploadAuthTokenGetter = () => Promise<string | null> | string | null;

let uploadAuthTokenGetter: UploadAuthTokenGetter | null = null;

/**
 * Registers the Clerk token getter used by upload requests. Needed because the
 * CMS and API live on different domains, so session cookies are not sent with
 * the multipart upload calls.
 */
export function setUploadAuthTokenGetter(getter: UploadAuthTokenGetter | null): void {
  uploadAuthTokenGetter = getter;
}

async function authHeaders(): Promise<Record<string, string>> {
  if (!uploadAuthTokenGetter) return {};
  try {
    const token = await uploadAuthTokenGetter();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

// Vercel serverless functions reject request bodies above 4.5 MB. Photos are
// compressed in the browser to stay comfortably below that limit.
const MAX_DIRECT_UPLOAD_BYTES = 3.8 * 1024 * 1024;

async function decodeImage(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    };
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('decode failed'));
      element.src = url;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

async function optimizeImage(file: File): Promise<File> {
  if (
    typeof document === 'undefined' ||
    file.type === 'image/gif' ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
  ) {
    return file;
  }

  try {
    const decoded = await decodeImage(file);
    try {
      if (
        file.size <= 1.2 * 1024 * 1024 &&
        Math.max(decoded.width, decoded.height) <= 1920
      ) {
        return file;
      }

      const attempts = [
        { maxDimension: 1920, quality: 0.82 },
        { maxDimension: 1600, quality: 0.74 },
        { maxDimension: 1280, quality: 0.68 },
      ];
      let best: Blob | null = null;

      for (const attempt of attempts) {
        const scale = Math.min(1, attempt.maxDimension / Math.max(decoded.width, decoded.height));
        const width = Math.max(1, Math.round(decoded.width * scale));
        const height = Math.max(1, Math.round(decoded.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) break;
        context.drawImage(decoded.source, 0, 0, width, height);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/webp', attempt.quality),
        );
        if (!blob) continue;
        if (!best || blob.size < best.size) best = blob;
        if (blob.size <= MAX_DIRECT_UPLOAD_BYTES) break;
      }

      if (!best) return file;
      if (best.size >= file.size && file.size <= MAX_DIRECT_UPLOAD_BYTES) return file;

      const baseName = file.name.replace(/\.[^.]+$/, '') || 'foto';
      // Some browsers silently fall back to PNG when WebP encoding is not
      // supported. Keep the real MIME type so the server's byte check matches.
      const outputType = ['image/webp', 'image/jpeg', 'image/png'].includes(best.type)
        ? best.type
        : 'image/png';
      const extension = outputType === 'image/webp' ? 'webp' : outputType === 'image/jpeg' ? 'jpg' : 'png';
      return new File([best], `${baseName}.${extension}`, {
        type: outputType,
        lastModified: file.lastModified,
      });
    } finally {
      decoded.close();
    }
  } catch {
    return file;
  }
}

/**
 * React hook for handling file uploads.
 *
 * Flow:
 * 1. Compress large images in the browser so they fit the serverless limit.
 * 2. Request an authenticated upload target from the backend.
 * 3. PUT the file bytes to that target with the Clerk bearer token.
 */
export function useUpload(options: UseUploadOptions = {}) {
  const basePath = options.basePath ?? '/api/storage';
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [progress, setProgress] = useState(0);

  const requestUploadUrl = useCallback(
    async (file: File): Promise<UploadResponse> => {
      const response = await fetch(`${basePath}/uploads/request-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(await authHeaders()),
        },
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          contentType: file.type || 'application/octet-stream',
        }),
      });

      if (!response.ok) {
        const errorData = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errorData.error || 'Gagal menyiapkan tautan unggah.');
      }

      return response.json();
    },
    [basePath],
  );

  const uploadToPresignedUrl = useCallback(
    async (file: File, uploadURL: string): Promise<void> => {
      const response = await fetch(uploadURL, {
        method: 'PUT',
        body: file,
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          ...(await authHeaders()),
        },
      });

      if (!response.ok) {
        const errorData = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errorData.error || 'Gagal mengunggah foto ke penyimpanan.');
      }
    },
    [],
  );

  const uploadFile = useCallback(
    async (inputFile: File): Promise<UploadResponse> => {
      setIsUploading(true);
      setError(null);
      setProgress(0);

      try {
        setProgress(5);
        const file = await optimizeImage(inputFile);

        setProgress(20);
        const uploadResponse = await requestUploadUrl(file);

        setProgress(35);
        await uploadToPresignedUrl(file, uploadResponse.uploadURL);

        setProgress(100);
        options.onSuccess?.(uploadResponse);
        return uploadResponse;
      } catch (err) {
        const error = err instanceof Error ? err : new Error('Gagal mengunggah foto.');
        setError(error);
        options.onError?.(error);
        throw error;
      } finally {
        setIsUploading(false);
      }
    },
    [requestUploadUrl, uploadToPresignedUrl, options],
  );

  const getUploadParameters = useCallback(
    async (
      file: UppyFile<Record<string, unknown>, Record<string, unknown>>,
    ): Promise<{
      method: 'PUT';
      url: string;
      headers?: Record<string, string>;
    }> => {
      const response = await fetch(`${basePath}/uploads/request-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(await authHeaders()),
        },
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          contentType: file.type || 'application/octet-stream',
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to get upload URL');
      }

      const data = await response.json();
      return {
        method: 'PUT',
        url: data.uploadURL,
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          ...(await authHeaders()),
        },
      };
    },
    [basePath],
  );

  return {
    uploadFile,
    getUploadParameters,
    isUploading,
    error,
    progress,
  };
}
