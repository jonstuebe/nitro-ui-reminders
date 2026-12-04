# nitro-ui-reminders

Reminders for [NitroUI](https://nitro-ui.com) apps on iOS through EventKit: permissions, reminder lists, reading, writing and change events.

It follows the reminder half of expo-calendar: EventKit's `EKReminder`, kept in reminder lists (`EKCalendar`s for reminders). Calendar events are not covered; see `nitro-ui-calendar` for those.

## Platforms

| Platform | Minimum | Backend |
| --- | --- | --- |
| iOS | 16.0 (iOS 17+ asks for full access) | EventKit |
| Android | API 26 (builds, but unsupported) | None: Android has no system reminders store or public API for one |

On Android the package builds and links, `isAvailableAsync()` resolves `false`, every other function rejects with code `Unsupported`, and `addRemindersChangeListener` never fires. Expo's reminders are iOS-only for the same reason.

Requires `nitro-core` 1.0.0 alpha and NitroUI 0.3.

## Install

```sh
bun add nitro-ui-reminders
# or: npm install nitro-ui-reminders
bun run nitro-ui prepare
```

`nitro-ui prepare` links the package's native code into the app. Then add the native setup below and rebuild the app.

## Native setup

### iOS: Info.plist

iOS ends the app if it asks for reminders access without a usage description, so add both keys to `ios/<App>/Info.plist`. This package rejects `requestRemindersPermissionsAsync` with code `Failed` when the key it needs is missing, instead of crashing.

```xml
<!-- iOS 17+: full access to reminders. -->
<key>NSRemindersFullAccessUsageDescription</key>
<string>This app shows your reminders and adds new ones.</string>
<!-- iOS 16 and earlier. -->
<key>NSRemindersUsageDescription</key>
<string>This app shows your reminders and adds new ones.</string>
```

No entitlement or background mode is needed.

### Android

Nothing. There is no permission to declare, since there is no store to access.

## Usage

```ts
import {
  addRemindersChangeListener,
  createReminderAsync,
  getRemindersAsync,
  isAvailableAsync,
  RemindersError,
  requestRemindersPermissionsAsync,
  updateReminderAsync
} from 'nitro-ui-reminders'

if (await isAvailableAsync()) {
  const { granted } = await requestRemindersPermissionsAsync()
  if (granted) {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(9, 0, 0, 0)

    // In the default list, since there's no listId.
    const reminder = await createReminderAsync({
      title: 'Water the plants',
      dueDate: tomorrow,
      priority: 'high',
      alarms: [{ relativeOffset: -15 }]
    })

    await updateReminderAsync(reminder.id, { completed: true, notes: null })

    const open = await getRemindersAsync({ status: 'incomplete' }) // every list, by due date

    const unsubscribe = addRemindersChangeListener(() => {
      // Something changed, in this app or another: re-read what you show.
    })
  }
}

try {
  await createReminderAsync({ listId: 'no-such-list', title: 'Nowhere' })
} catch (error) {
  if (error instanceof RemindersError && error.code === 'ListNotFound') {
    // No reminder list with that ID.
  }
}
```

The [`example/`](example) app calls every function on one screen.

## API

Every function except `addRemindersChangeListener` returns a Promise. Dates are JavaScript `Date`s. Failures reject with a [`RemindersError`](#errors).

### Availability and permissions

| Function | Returns | |
| --- | --- | --- |
| `isAvailableAsync()` | `boolean` | `true` on iOS, `false` on Android. Never rejects. |
| `getRemindersPermissionsAsync()` | `PermissionResponse` | The current state, without prompting. |
| `requestRemindersPermissionsAsync()` | `PermissionResponse` | Shows the system prompt when it can (full access on iOS 17+), and resolves with the state after the answer. |
| `getPermissionsAsync` / `requestPermissionsAsync` | | Aliases of the two above. |

```ts
interface PermissionResponse {
  status: 'granted' | 'denied' | 'undetermined'
  granted: boolean        // status === 'granted'
  canAskAgain: boolean    // false: the system won't prompt again, send the person to Settings
  expires: 'never'
}
```

Every function below needs access and rejects with `PermissionDenied` without it.

### Reminder lists

| Function | Returns |
| --- | --- |
| `getReminderListsAsync()` | `ReminderList[]` |
| `getDefaultReminderListAsync()` | `ReminderList`: where new reminders go. Rejects with `ListNotFound` when there's none. |
| `createReminderListAsync({ title, color? })` | `ReminderList` |
| `deleteReminderListAsync(id)` | `void`: deletes the list and its reminders |

```ts
interface ReminderList {
  id: string
  title: string
  color: string               // '#RRGGBB'
  sourceName: string          // the account: iCloud, Exchange, a local account...
  sourceType: string          // 'local' | 'caldav' | 'exchange' | 'other'
  allowsModifications: boolean
  isDefault: boolean          // where new reminders go
}

interface NewReminderList { title: string; color?: string }
```

`createReminderListAsync` creates the list in the default list's account, falling back to a local or CalDAV account when that one doesn't take new lists.

### Reminders

| Function | Returns |
| --- | --- |
| `getRemindersAsync(query?: ReminderQuery)` | `Reminder[]`: incomplete reminders in every list when `query` is left out |
| `getReminderAsync(id)` | `Reminder` |
| `createReminderAsync(reminder: NewReminder)` | `Reminder`: the saved reminder, in the default list unless `listId` says otherwise |
| `updateReminderAsync(id, details: ReminderDetails)` | `Reminder`: the saved reminder. `{ completed: true }` completes it. |
| `deleteReminderAsync(id)` | `void` |

```ts
interface Reminder {
  id: string
  listId: string
  title: string
  notes?: string
  url?: string
  startDate?: Date
  dueDate?: Date
  allDay: boolean             // the dates are days, without a time
  completed: boolean
  completionDate?: Date
  priority: 'none' | 'high' | 'medium' | 'low'
  alarms: ReminderAlarm[]
  creationDate?: Date
  lastModifiedDate?: Date
}

interface ReminderDetails {   // left-out fields keep their value on update
  listId?: string             // moves the reminder on update
  title?: string
  notes?: string | null       // null (or '') empties it
  url?: string | null         // null (or '') empties it
  startDate?: Date | null     // null empties it
  dueDate?: Date | null       // null empties it
  allDay?: boolean            // store the dates as days
  completed?: boolean         // completing sets completionDate; un-completing clears it
  priority?: 'none' | 'high' | 'medium' | 'low'
  alarms?: ReminderAlarm[]    // replaces the reminder's alarms
}

interface NewReminder extends ReminderDetails { title: string }

interface ReminderAlarm {
  relativeOffset?: number     // minutes from the due date; -15 = a quarter of an hour before
  absoluteDate?: Date
}

interface ReminderQuery {
  status?: 'incomplete' | 'completed' | 'all'   // default 'incomplete'
  listIds?: string[]          // every list when left out or empty
  startDate?: Date            // bound the due date of incomplete reminders
  endDate?: Date              // and the completion date of completed ones; 'all' ignores them
}
```

Incomplete reminders come sorted by due date, undated last; completed ones newest first; `all` puts incomplete ones first.

Priority folds EventKit's 0–9 into the Reminders app's levels: 1–4 read as `high`, 5 as `medium`, 6–9 as `low`; writing stores 1, 5 or 9.

### Changes

| Function | Returns |
| --- | --- |
| `addRemindersChangeListener(listener: () => void)` | `() => void`: call it to remove the listener |

Fires on iOS's `EKEventStoreChanged`, when reminders change in this app or another. EventKit keeps events and reminders in one store, so it also fires when calendar events change. It works without access but only fires once the app has it. On Android it never fires.

### Errors

Every rejection is a `RemindersError` (`error.name === 'RemindersError'`) with a typed `code`:

| `code` | When |
| --- | --- |
| `PermissionDenied` | The app has no reminders access. |
| `ListNotFound` | No reminder list with that ID, or (for a new reminder) no default list. |
| `ReminderNotFound` | No reminder with that ID. |
| `ReadOnly` | The list, or the reminder's list, can't be changed. |
| `Invalid` | The fields don't make a reminder: no title, a start after the due date, an invalid `Date`, a URL or color that doesn't parse, a query range that ends before it starts. |
| `Unsupported` | Android: there is no reminders store. |
| `Failed` | Anything else, such as a missing Info.plist usage description or the store refusing a save. |

`isRemindersError(error, code?)` narrows an unknown error. All types above are exported, along with `RemindersErrorCode`, `PermissionStatus`, `ReminderPriority` and `ReminderStatus`.

## Platform differences and limitations

- **iOS only.** Android has no system reminders store: Google Tasks and Keep keep theirs private. Rather than fake reminders with calendar events, every call rejects with `Unsupported`.
- **Full access only.** Reminders have no write-only access on iOS 17+, unlike calendar events.
- **Alarms**: location alarms are left out of `alarms` when reading, and can't be created.
- **Recurrence** isn't supported: recurring reminders read back without their rule, and you can't set one.
- **Change events** also fire for calendar event changes (one EventKit store).
- **Not tested on devices yet**: this 0.1.0 release builds on both platforms, but has not been checked against a real reminders store on a device.

## Expo equivalent

This package covers the reminder half of [`expo-calendar`](https://docs.expo.dev/versions/latest/sdk/calendar/) (`getRemindersAsync`, `createReminderAsync`, `updateReminderAsync`, `deleteReminderAsync`, `getRemindersPermissionsAsync`, `requestRemindersPermissionsAsync`, and `getCalendarsAsync(EntityTypes.REMINDER)` as `getReminderListsAsync`). Differences: create and update resolve with the full `Reminder` rather than an ID; `getRemindersAsync` takes one query object, with `status: 'all'` in place of `null`; priorities are named levels; recurrence rules aren't supported.

## License

[MIT](LICENSE) © 2026 Jon Stuebe
