# Tracksy — Storage, Backup and Reinstall Guide

**File:** `STORAGE_BACKUP.md` (project root)

This file explains where Tracksy keeps data, how backup works, and how data is kept after uninstall and reinstall.

---

## 1. Quick summary

- Normal data lives in **AsyncStorage** inside the app. Android deletes it on uninstall.
- The app also keeps 2 backup copies:
  1. **Private safety file** inside the app folder. Android deletes it on uninstall. It helps after a crash.
  2. **Persistent backup folder**: `Internal storage/Documents/Tracksy/tracksy_safety_backup.json`. It is **outside the Android folder**. Android does **not** delete it on uninstall.
- After reinstall, Android removes the saved folder permission. The user must pick the `Documents` folder (or `Documents/Tracksy`) **one time**. Then the app reads the old backup and restores the data.
- On iOS, the persistent folder flow is not available.

---

## 2. Storage locations

| Data | Where it is stored | Survives uninstall? |
|------|-------------------|---------------------|
| Transactions, categories, reminders, settings, notes, todos, habits, voice note info, SMS bills | `AsyncStorage` keys `@smart_data_v4`, `@smart_cats_v3`, `@smart_reminders_v2`, `@smart_settings_v4`, `@smart_notes_v1`, `@smart_todos_v1`, `@smart_habits_v1`, `@smart_voice_v1`, `tracksy_sms` | No |
| Safety backup copy | `FileSystem.documentDirectory` + `tracksy_safety_backup.json` (app private folder) | No |
| Persistent backup copy | `Documents/Tracksy/tracksy_safety_backup.json` (selected with Android folder picker / SAF) | **Yes** |
| Folder URI choice | `AsyncStorage` key `tracksy_persistent_dir_uri` | No |
| Language, notifications inbox, manifestation, notes screen, voice notes screen, habit timers | Other `AsyncStorage` keys (`@tracksy_language_v1`, `@tracksy_manifestations`, `@tracksy_notes`, `@tracksy_voice_notes`, etc.) | No |
| Manual export file | User-chosen location from `Backup Database (Export)` | Yes, if the user keeps the file |

Note: the JSON backup stores voice note details (`uri`, title, date), not the audio file itself.

---

## 3. Code map

| File | Role |
|------|------|
| `context/DatabaseContext.tsx` | Loads all data, merges backups, saves the safety file, restores from the persistent folder |
| `utils/persistentStorage.ts` | Android folder picker (SAF), creates `Documents/Tracksy`, reads and writes the persistent backup file |
| `app/onboarding.tsx` | `RESTORE OLD DATA` button for fresh reinstall |
| `app/(tabs)/profile.tsx` | `Tracksy Storage` card: `Choose Folder`, `Save Now`, restore on folder pick |
| `app/settings.tsx` | `Set Persistent Backup Folder` option with restore on folder pick |
| `app/_layout.tsx` | `Old data restored` notice modal |

---

## 4. How it works

### Normal use
1. App loads data from `AsyncStorage` and the private safety file.
2. App also reads `Documents/Tracksy/tracksy_safety_backup.json` when the folder URI is saved.
3. On every data change, `saveToSafetyFile()` writes to:
   - app private safety file
   - `Documents/Tracksy/tracksy_safety_backup.json` (if the folder is set)

### First install / no backup
- No folder URI is saved.
- Backup writes only to the private safety file.
- The user can open **Profile → Tracksy Storage → Choose Folder** or **Settings → Set Persistent Backup Folder**.
- The picker opens in `Documents`. The app creates or reuses the `Tracksy` folder inside it.
- Saved path: `Internal storage/Documents/Tracksy`.

### App update
- Android keeps `AsyncStorage`, app files, and folder permission on update.
- Data and the persistent folder link stay intact.

### Uninstall
- Android deletes `AsyncStorage` and the app private folder.
- `Documents/Tracksy/tracksy_safety_backup.json` stays on the phone.
- Android also removes the folder permission and the saved URI key.

### Reinstall
1. App finds empty local data. Backup is not touched.
2. The user can restore in 3 ways:
   - Onboarding → `RESTORE OLD DATA` → pick `Documents`
   - Profile → `Tracksy Storage` → `Choose Folder` → pick `Documents`
   - Settings → `Set Persistent Backup Folder` → pick `Documents`
3. The app opens the Android folder picker at `Documents`.
4. After the user grants the folder, `ensureTracksyFolder()` finds or creates `Tracksy`.
5. `restoreFromPersistentFolder(uri)` reads `tracksy_safety_backup.json` and merges old data into the app.
6. Old data is written to `AsyncStorage`, state updates, and the `Old data restored` notice shows the folder path.
7. The folder URI is saved. Future backups go to `Documents/Tracksy` automatically.

Important: the app reads old data **before** writing. It never overwrites the old backup with empty data.

### Old data merge rule
- Lists are merged by `id`. Duplicate ids are removed.
- Current settings are merged with backup settings. Backup settings win in the restore function.

### Factory reset
`clearAllData()` deletes:
- all main `AsyncStorage` keys
- private safety file
- persistent backup file in `Documents/Tracksy`

---

## 5. Why the user must pick the folder after reinstall

Android Security (Scoped Storage) does not let an app write to public folders like `Documents` without permission. The app gets this permission with the Android folder picker (`StorageAccessFramework`).

Android removes this permission on uninstall. So the app cannot open `Documents/Tracksy` silently after reinstall. One tap on the folder restores access. The file itself is never deleted.

---

## 6. Limits

- Persistent folder works on Android only.
- If the user deletes `Documents/Tracksy`, the uninstall backup is gone.
- If the user does not set the folder before uninstall, only `Export` backup can restore data.
- Android may keep the permission on some devices after update. It is removed on uninstall.
- Folder path can differ if the user picks another folder. The app still creates `Tracksy` inside the picked folder.
