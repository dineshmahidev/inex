import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

const { StorageAccessFramework } = FileSystem;

const URI_KEY = 'tracksy_persistent_dir_uri';
const FILE_NAME = 'tracksy_safety_backup.json';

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

/**
 * Asks the user to pick (or create) a folder that will keep the Tracksy backup
 * even after the app is uninstalled. On Android this uses the Storage Access
 * Framework. Returns the granted directory URI or null.
 */
export async function requestPersistentFolder(): Promise<string | null> {
  try {
    // Suggest a "Tracksy" folder in the device root/Documents area when possible
    let initial: string | null = null;
    try {
      initial = StorageAccessFramework.getUriForDirectoryInRoot('Tracksy');
    } catch {}
    const result = await StorageAccessFramework.requestDirectoryPermissionsAsync(initial);
    if (result.granted) {
      await setPersistentDirUri(result.directoryUri);
      return result.directoryUri;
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
  try {
    const fileUri = await findFileUri(dirUri);
    if (!fileUri) return null;
    const content = await FileSystem.readAsStringAsync(fileUri);
    return JSON.parse(content);
  } catch (e) {
    console.warn('readPersistentBackup failed', e);
    return null;
  }
}

export async function clearPersistentBackup(): Promise<void> {
  const dirUri = await getPersistentDirUri();
  if (!dirUri) return;
  try {
    const fileUri = await findFileUri(dirUri);
    if (fileUri) await FileSystem.deleteAsync(fileUri, { idempotent: true });
  } catch {}
}
