import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import {
  requestMediaLibraryPermissions,
  checkMediaLibraryPermissions,
  saveToMediaLibrary,
} from './mediaLibraryAdapter';
import { DownloadItem, DownloadProgress, DownloadStatus } from '../../types/download';
import { MediaItem, MediaMetadata } from '../../types/media';
import { generateSafeFileName } from '../retrieval/urlValidator';
import { settingsStorage } from '../storage/settingsStorage';
import { resolveBackendUrl } from '../../utils/networkUtils';

export interface ActiveDownloadHandle {
  id: string;
  resumable?: FileSystem.DownloadResumable;
  abortController?: AbortController;
  cancel: () => Promise<void>;
}

export class DownloadManager {
  private activeDownloads: Map<string, ActiveDownloadHandle> = new Map();

  async requestStoragePermission(): Promise<boolean> {
    return requestMediaLibraryPermissions();
  }

  async checkStoragePermission(): Promise<boolean> {
    return checkMediaLibraryPermissions();
  }

  async startDownload(
    metadata: MediaMetadata,
    selectedItem: MediaItem,
    customFilename?: string,
    autoSaveGallery: boolean = true,
    onProgress?: (progress: DownloadProgress) => void,
    onStatusChange?: (status: DownloadStatus, error?: string) => void
  ): Promise<DownloadItem> {
    const downloadId = `dl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const extension = selectedItem.type === 'video' ? 'mp4' : 'jpg';

    let fileName = customFilename?.trim() || generateSafeFileName(metadata.title, metadata.platform, extension);
    if (!fileName.endsWith(`.${extension}`)) {
      fileName = `${fileName}.${extension}`;
    }

    let downloadUrl = selectedItem.url;
    if (downloadUrl && downloadUrl.startsWith('/')) {
      const settings = await settingsStorage.getSettings();
      const base = resolveBackendUrl(settings.customBackendEndpoint);
      downloadUrl = `${base}${downloadUrl}`;
    } else if (downloadUrl) {
      downloadUrl = resolveBackendUrl(downloadUrl);
    }

    if (!downloadUrl) {
      throw new Error('No valid download URL provided for this media item.');
    }

    if (Platform.OS === 'web') {
      return this.startWebDownload({
        downloadId,
        downloadUrl,
        fileName,
        metadata,
        selectedItem,
        onProgress,
        onStatusChange,
      });
    }

    onStatusChange?.('downloading');

    const downloadDir = `${FileSystem.documentDirectory}downloads/`;
    const dirInfo = await FileSystem.getInfoAsync(downloadDir);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(downloadDir, { intermediates: true });
    }

    let targetFileUri = `${downloadDir}${fileName}`;
    let fileInfo = await FileSystem.getInfoAsync(targetFileUri);
    let counter = 1;
    while (fileInfo.exists) {
      const baseName = fileName.replace(`.${extension}`, '');
      targetFileUri = `${downloadDir}${baseName}_${counter}.${extension}`;
      fileInfo = await FileSystem.getInfoAsync(targetFileUri);
      counter++;
    }

    let downloadResumable: FileSystem.DownloadResumable | null = null;
    let isCancelled = false;

    const handle: ActiveDownloadHandle = {
      id: downloadId,
      cancel: async () => {
        isCancelled = true;
        if (downloadResumable) {
          try {
            await downloadResumable.cancelAsync();
          } catch {
            // Ignore
          }
        }
        onStatusChange?.('cancelled');
      },
    };

    this.activeDownloads.set(downloadId, handle);

    try {
      downloadResumable = FileSystem.createDownloadResumable(
        downloadUrl,
        targetFileUri,
        {},
        (downloadProgress) => {
          if (isCancelled) return;
          const total = downloadProgress.totalBytesExpectedToWrite;
          const written = downloadProgress.totalBytesWritten;
          const fraction = total > 0 ? written / total : 0;
          onProgress?.({
            totalBytes: total,
            downloadedBytes: written,
            fraction: Math.min(1, Math.max(0, fraction)),
          });
        }
      );

      handle.resumable = downloadResumable;
      const result = await downloadResumable.downloadAsync();

      if (isCancelled) {
        try {
          await FileSystem.deleteAsync(targetFileUri, { idempotent: true });
        } catch {
          // Ignore
        }
        throw new Error('Download was cancelled.');
      }

      if (!result?.uri) {
        throw new Error('Download completed but file could not be verified.');
      }

      const savedInfo = await FileSystem.getInfoAsync(result.uri);
      if (!savedInfo.exists) {
        throw new Error('File download verification failed: target file is missing.');
      }

      onStatusChange?.('saving');

      let savedToGallery = false;
      if (autoSaveGallery) {
        try {
          const hasPermission = await this.requestStoragePermission();
          if (hasPermission) {
            await saveToMediaLibrary(result.uri);
            savedToGallery = true;
          }
        } catch (mediaLibErr) {
          console.warn('Could not save to MediaLibrary (still saved to app storage):', mediaLibErr);
        }
      }

      const completedItem: DownloadItem = {
        id: downloadId,
        sourceUrl: metadata.canonicalUrl,
        platform: metadata.platform,
        mediaType: selectedItem.type,
        title: metadata.title,
        thumbnailUri: selectedItem.thumbnailUrl || metadata.thumbnailUrl,
        fileUri: result.uri,
        fileName,
        fileSizeBytes: (savedInfo as any).size || 0,
        downloadedAt: Date.now(),
        status: 'completed',
        savedToGallery,
      };

      onStatusChange?.('completed');
      return completedItem;
    } catch (err: any) {
      if (isCancelled) {
        onStatusChange?.('cancelled');
        throw new Error('Download cancelled');
      }
      const errorMessage = err?.message || 'Download failed due to a network error.';
      onStatusChange?.('failed', errorMessage);
      throw err;
    } finally {
      this.activeDownloads.delete(downloadId);
    }
  }

  private async startWebDownload(args: {
    downloadId: string;
    downloadUrl: string;
    fileName: string;
    metadata: MediaMetadata;
    selectedItem: MediaItem;
    onProgress?: (progress: DownloadProgress) => void;
    onStatusChange?: (status: DownloadStatus, error?: string) => void;
  }): Promise<DownloadItem> {
    const { downloadId, downloadUrl, fileName, metadata, selectedItem, onProgress, onStatusChange } = args;
    const abortController = new AbortController();
    let isCancelled = false;

    const handle: ActiveDownloadHandle = {
      id: downloadId,
      abortController,
      cancel: async () => {
        isCancelled = true;
        abortController.abort();
        onStatusChange?.('cancelled');
      },
    };
    this.activeDownloads.set(downloadId, handle);
    onStatusChange?.('downloading');

    try {
      const response = await fetch(downloadUrl, { signal: abortController.signal });
      if (!response.ok) {
        throw new Error(`Download failed with status ${response.status}`);
      }

      const total = Number(response.headers.get('content-length') || 0);
      let downloaded = 0;
      let blob: Blob;

      if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            downloaded += value.byteLength;
            const fraction = total > 0 ? downloaded / total : 0;
            onProgress?.({
              totalBytes: total,
              downloadedBytes: downloaded,
              fraction: Math.min(1, Math.max(0, fraction)),
            });
          }
        }
        blob = new Blob(chunks, { type: response.headers.get('content-type') || 'application/octet-stream' });
      } else {
        blob = await response.blob();
        downloaded = blob.size;
        onProgress?.({ totalBytes: blob.size, downloadedBytes: blob.size, fraction: 1 });
      }

      if (isCancelled) throw new Error('Download cancelled');

      onStatusChange?.('saving');
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = fileName;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);

      const completedItem: DownloadItem = {
        id: downloadId,
        sourceUrl: metadata.canonicalUrl,
        platform: metadata.platform,
        mediaType: selectedItem.type,
        title: metadata.title,
        thumbnailUri: selectedItem.thumbnailUrl || metadata.thumbnailUrl,
        fileUri: objectUrl,
        fileName,
        fileSizeBytes: blob.size || downloaded,
        downloadedAt: Date.now(),
        status: 'completed',
        savedToGallery: false,
      };

      onStatusChange?.('completed');
      return completedItem;
    } catch (err: any) {
      if (isCancelled || err?.name === 'AbortError') {
        onStatusChange?.('cancelled');
        throw new Error('Download cancelled');
      }
      const errorMessage = err?.message || 'Download failed due to a network error.';
      onStatusChange?.('failed', errorMessage);
      throw err;
    } finally {
      this.activeDownloads.delete(downloadId);
    }
  }

  async cancelDownload(downloadId: string): Promise<void> {
    const handle = this.activeDownloads.get(downloadId);
    if (handle) {
      await handle.cancel();
      this.activeDownloads.delete(downloadId);
    }
  }
}

export const downloadManager = new DownloadManager();
