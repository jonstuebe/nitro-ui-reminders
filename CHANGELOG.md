# Changelog

## 0.1.0 — initial release

- Availability: `isAvailableAsync` (true on iOS, false on Android).
- Reminders permissions (`getRemindersPermissionsAsync`, `requestRemindersPermissionsAsync`), returning an Expo-style `PermissionResponse`.
- Reminder lists: `getReminderListsAsync`, `getDefaultReminderListAsync`, `createReminderListAsync`, `deleteReminderListAsync`.
- Reminders: `getRemindersAsync`, `getReminderAsync`, `createReminderAsync`, `updateReminderAsync`, `deleteReminderAsync`, with priorities, alarms, all-day dates and `null` to clear a field.
- Change notifications: `addRemindersChangeListener`.
- Typed errors: `RemindersError` with a `RemindersErrorCode`.
- Android builds, but has no reminders store: every call rejects with `Unsupported`.
