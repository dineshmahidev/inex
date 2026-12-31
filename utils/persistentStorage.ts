import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

const { StorageAccessFramework } = FileSystem;

const URI_KEY = 'tracksy_persistent_dir_uri';
const FILE_NAME = 'tracksy_safety_backup.json';

/** Parent folder where the Tracksy folder is created (outside the Android folder). */
export const TRACKSY_PARENT_FOLDER = 'Documents';

/** Folder that holds the backup on the device. */
export const TRACKSY_FOLDER_NAME = 'Tracksy';

const decode = (uri: string): string => {
  try {
    return decodeURIComponent(uri);
  } catch {
    return uri;
  }
};

/** Last part of a SAF folder URI, e.g. "Tracksy". */
export function getFolderName(uri: string | null): string {
  if (!uri) return '';
  const decoded = decode(uri).replace(/\/+$/, '');
  const parts = decoded.split(/[:/]/).filter(Boolean);
  return parts[parts.length - 1] || '';
}

/** Readable path for display, e.g. "Internal storage/Documents/Tracksy". */
export function getFolderDisplayPath(uri: string | null): string {
  if (!uri) return 'No folder selected';
  const decoded = decode(uri.replace(/\/+$/, ''));
  const treeIndex = decoded.indexOf('/tree/');
  const raw = treeIndex >= 0 ? decoded.slice(treeIndex + 6) : decoded;
  const cleaned = raw.replace(/^primary:/, 'Internal storage/').replace(/:/g, '/');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts[0] === 'primary') parts[0] = 'Internal storage';
  return parts.join('/') || decoded;
}

export async function getPersistentDirUri(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(URI_KEY);
  } catch {
    return null;
  }
}

export async function setPersistentDirUri(uri: string | null): Promise<void> {
  try {
    if (uri) await AsyncStorage.setItem(URI_KEY, uri);
    else await AsyncStorage.removeItem(URI_KEY);
  } catch {}
}

/** Makes sure the backup folder is named "Tracksy" inside the picked folder. */
async function ensureTracksyFolder(dirUri: string): Promise<string> {
  if (getFolderName(dirUri).toLowerCase() === TRACKSY_FOLDER_NAME.toLowerCase()) {
    return dirUri;
  }
  try {
    const children = await StorageAccessFramework.readDirectoryAsync(dirUri);
    const existing = children.find(
      (child) => getFolderName(child).toLowerCase() === TRACKSY_FOLDER_NAME.toLowerCase()
    );
    if (existing) return existing;
  } catch {}
  try {
    return await StorageAccessFramework.makeDirectoryAsync(dirUri, TRACKSY_FOLDER_NAME);
  } catch {
    return dirUri;
  }
}

/**
 * Asks the user to pick (or create) a folder that will keep the Tracksy backup
 * even after the app is uninstalled. On Android this uses the Storage Access
 * Framework. The backup is always stored in a "Tracksy" folder.
 * Returns the granted directory URI or null.
 */
export async function requestPersistentFolder(): Promise<string | null> {
  try {
    let initial: string | null = null;
    try {
      // Open the picker in Documents so the app creates Documents/Tracksy,
      // outside the Android folder and outside app-private storage.
      initial = StorageAccessFramework.getUriForDirectoryInRoot(TRACKSY_PARENT_FOLDER);
    } catch {}
    const result = await StorageAccessFramework.requestDirectoryPermissionsAsync(initial);
    if (result.granted) {
      const folderUri = await ensureTracksyFolder(result.directoryUri);
      await setPersistentDirUri(folderUri);
      return folderUri;
    }
    return null;
  } catch (e) {
    console.warn('requestPersistentFolder failed', e);
    return null;
  }
}

async function findFileUri(dirUri: string): Promise<string | null> {
  try {
    const files = await StorageAccessFramework.readDirectoryAsync(dirUri);
    const match = files.find(f => f.toLowerCase().includes(FILE_NAME.toLowerCase().replace('.json', '')));
    return match || null;
  } catch {
    return null;
  }
}

export async function writePersistentBackup(data: any): Promise<boolean> {
  const dirUri = await getPersistentDirUri();
  if (!dirUri) return false;
  try {
    let fileUri = await findFileUri(dirUri);
    if (!fileUri) {
      fileUri = await StorageAccessFramework.createFileAsync(dirUri, 'tracksy_safety_backup', 'application/json');
    }
    await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(data));
    return true;
  } catch (e) {
    console.warn('writePersistentBackup failed', e);
    return false;
  }
}

export async function readPersistentBackup(): Promise<any | null> {
  const dirUri = await getPersistentDirUri();
  if (!dirUri) return null;
  return readBackupFromFolder(dirUri);
}

/** Reads the backup file from a specific folder URI (used before overwriting after reinstall). */
export async function readBackupFromFolder(dirUri: string): Promise<any | null> {
  try {
    const fileUri = await findFileUri(dirUri);
    if (!fileUri) return null;
    const content = await FileSystem.readAsStringAsync(fileUri);
    return JSON.parse(content);
  } catch (e) {
    console.warn('readBackupFromFolder failed', e);
    return null;
  }
}

/** Reads the persistent backup and returns it together with the folder path. */
export async function readPersistentBackupWithPath(): Promise<{ data: any; path: string } | null> {
  const dirUri = await getPersistentDirUri();
  if (!dirUri) return null;
  const data = await readPersistentBackup();
  if (!data) return null;
  return { data, path: getFolderDisplayPath(dirUri) };
}

export async function clearPersistentBackup(): Promise<void> {
  const dirUri = await getPersistentDirUri();
  if (!dirUri) return;
  try {
    const fileUri = await findFileUri(dirUri);
    if (fileUri) await FileSystem.deleteAsync(fileUri, { idempotent: true });
  } catch {}
}
