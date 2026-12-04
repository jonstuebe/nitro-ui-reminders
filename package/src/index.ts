// Reminders for NitroUI, after the reminder half of expo-calendar: EventKit's
// EKReminder on iOS, in reminder lists (EKCalendars for reminders). Every
// function returns a Promise; failures reject with a `RemindersError` whose
// `code` says why.
//
// Android has no system reminders store and no public API for one, so there
// `isAvailableAsync` resolves false and every other call rejects with code
// `Unsupported`.
import {
  type NativeReminder,
  type NativeReminderList,
  type ReminderAlarm as NativeReminderAlarm,
  type ReminderDetails as NativeReminderDetails,
  type ReminderField,
  Reminders as RemindersModule,
  type RemindersPermissionStatus as NativePermissionStatus
} from './Reminders.nitro'

// Types

/** Where a permission stands. */
export type PermissionStatus = 'granted' | 'denied' | 'undetermined'

/** A permission's state, the same shape as Expo's `PermissionResponse`. */
export interface PermissionResponse {
  status: PermissionStatus
  /** `status === 'granted'`. */
  granted: boolean
  /** False once the system won't show the prompt again: send the person to Settings instead. */
  canAskAgain: boolean
  /** Reminders access doesn't expire. */
  expires: 'never'
}

/** A reminder list, which EventKit and Expo call a calendar for reminders. */
export interface ReminderList {
  id: string
  title: string
  /** `#RRGGBB`. */
  color: string
  /** The account it belongs to: iCloud, Exchange, a local account... */
  sourceName: string
  /** `local`, `caldav`, `exchange` or `other`. */
  sourceType: string
  /** False for lists you can only read, such as some shared or managed lists. */
  allowsModifications: boolean
  /** The list new reminders go to. */
  isDefault: boolean
}

/** A reminder list to create. */
export interface NewReminderList {
  title: string
  /** `#RRGGBB`. */
  color?: string
}

/**
 * EventKit's 0–9 priority, folded into the Reminders app's levels: 1–4 read
 * as `high`, 5 as `medium`, 6–9 as `low`; writing stores 1, 5 or 9.
 */
export type ReminderPriority = 'none' | 'high' | 'medium' | 'low'

/**
 * An alarm: at `absoluteDate`, or `relativeOffset` minutes from the due date
 * (`-15` is a quarter of an hour before). Location alarms are left out when
 * reading.
 */
export interface ReminderAlarm {
  relativeOffset?: number
  absoluteDate?: Date
}

/** A reminder. */
export interface Reminder {
  id: string
  /** The list it's in. */
  listId: string
  title: string
  notes?: string
  url?: string
  startDate?: Date
  dueDate?: Date
  /** The dates are days, without a time. */
  allDay: boolean
  completed: boolean
  /** When it was completed. */
  completionDate?: Date
  priority: ReminderPriority
  alarms: ReminderAlarm[]
  creationDate?: Date
  lastModifiedDate?: Date
}

/** A reminder's fields to set. Left-out (`undefined`) fields keep their value on update. */
export interface ReminderDetails {
  /** The list; the default one when a new reminder leaves it out. Moves the reminder on update. */
  listId?: string
  title?: string
  /** `null` (or `''`) empties it. */
  notes?: string | null
  /** `null` (or `''`) empties it. */
  url?: string | null
  /** `null` empties it. */
  startDate?: Date | null
  /** `null` empties it. */
  dueDate?: Date | null
  /** Store the dates as days, without a time. */
  allDay?: boolean
  /** Completing sets `completionDate` to now; un-completing clears it. */
  completed?: boolean
  priority?: ReminderPriority
  /** Replaces the reminder's alarms. */
  alarms?: ReminderAlarm[]
}

/** A new reminder: a title at least. */
export interface NewReminder extends ReminderDetails {
  title: string
}

/** Which reminders: `incomplete`, `completed`, or `all` (Expo's `ReminderStatus`, with `all` for its `null`). */
export type ReminderStatus = 'incomplete' | 'completed' | 'all'

/**
 * A reminders search. Incomplete reminders come by due date, undated last;
 * completed ones newest first.
 */
export interface ReminderQuery {
  /** Default `incomplete`. */
  status?: ReminderStatus
  /** Only these lists; every list when left out or empty. */
  listIds?: string[]
  /**
   * Bound the due date of incomplete reminders and the completion date of
   * completed ones. `all` ignores them.
   */
  startDate?: Date
  endDate?: Date
}

// Errors

/**
 * - `PermissionDenied`: the app has no reminders access.
 * - `ListNotFound`: no reminder list with that ID, or (for a new reminder) no default list.
 * - `ReminderNotFound`: no reminder with that ID.
 * - `ReadOnly`: the list, or the reminder's list, can't be changed.
 * - `Invalid`: the fields don't make a reminder: no title, a start after the due date, a URL or color that doesn't parse.
 * - `Unsupported`: this platform has no reminders store (every call on Android).
 * - `Failed`: anything else, such as a missing Info.plist usage description.
 */
export type RemindersErrorCode =
  | 'PermissionDenied'
  | 'ListNotFound'
  | 'ReminderNotFound'
  | 'ReadOnly'
  | 'Invalid'
  | 'Unsupported'
  | 'Failed'

const errorCodes: ReadonlySet<string> = new Set<RemindersErrorCode>([
  'PermissionDenied',
  'ListNotFound',
  'ReminderNotFound',
  'ReadOnly',
  'Invalid',
  'Unsupported',
  'Failed'
])

/** Every rejection from this package. */
export class RemindersError extends Error {
  override readonly name = 'RemindersError'
  readonly code: RemindersErrorCode

  constructor(code: RemindersErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.code = code
  }
}

/** True for a `RemindersError`, optionally with the given code. */
export const isRemindersError = (error: unknown, code?: RemindersErrorCode): error is RemindersError =>
  error instanceof RemindersError && (code === undefined || error.code === code)

/**
 * The native side starts each failure with `[Code]`. Nitro puts the method
 * in front of it on iOS, and the exception's class name and stack trace
 * around it on Android, so look for it in the first line.
 */
const toRemindersError = (error: unknown): RemindersError => {
  if (error instanceof RemindersError) return error
  const firstLine = (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? ''
  const match = /\[(\w+)\]\s*(.*)$/.exec(firstLine)
  if (match && errorCodes.has(match[1]!)) {
    return new RemindersError(match[1] as RemindersErrorCode, match[2]!, { cause: error })
  }
  return new RemindersError('Failed', firstLine, { cause: error })
}

// Native

let native: RemindersModule | undefined
const getNative = (): RemindersModule => (native ??= new RemindersModule())

/** Runs a native call; synchronous throws and rejections both become `RemindersError` rejections. */
const call = async <A>(run: (reminders: RemindersModule) => Promise<A>): Promise<A> => {
  try {
    return await run(getNative())
  } catch (error) {
    throw toRemindersError(error)
  }
}

const toPermission = ({ status, canAskAgain }: { status: NativePermissionStatus; canAskAgain: boolean }): PermissionResponse => {
  const mapped: PermissionStatus = status === 'limited' ? 'granted' : status
  return { status: mapped, granted: mapped === 'granted', canAskAgain, expires: 'never' }
}

const toList = (list: NativeReminderList): ReminderList => ({
  id: list.id,
  title: list.title,
  color: list.color,
  sourceName: list.sourceName,
  sourceType: list.sourceType,
  allowsModifications: list.allowsModifications,
  isDefault: list.isDefault
})

const toAlarm = (alarm: NativeReminderAlarm): ReminderAlarm => ({
  ...(alarm.relativeOffset !== undefined ? { relativeOffset: alarm.relativeOffset } : {}),
  ...(alarm.absoluteDate !== undefined ? { absoluteDate: new Date(alarm.absoluteDate) } : {})
})

const toReminder = (reminder: NativeReminder): Reminder => ({
  id: reminder.id,
  listId: reminder.listId,
  title: reminder.title,
  ...(reminder.notes !== undefined ? { notes: reminder.notes } : {}),
  ...(reminder.url !== undefined ? { url: reminder.url } : {}),
  ...(reminder.startDate !== undefined ? { startDate: new Date(reminder.startDate) } : {}),
  ...(reminder.dueDate !== undefined ? { dueDate: new Date(reminder.dueDate) } : {}),
  allDay: reminder.allDay,
  completed: reminder.completed,
  ...(reminder.completionDate !== undefined ? { completionDate: new Date(reminder.completionDate) } : {}),
  priority: reminder.priority,
  alarms: reminder.alarms.map(toAlarm),
  ...(reminder.creationDate !== undefined ? { creationDate: new Date(reminder.creationDate) } : {}),
  ...(reminder.lastModifiedDate !== undefined ? { lastModifiedDate: new Date(reminder.lastModifiedDate) } : {})
})

const time = (date: Date): number => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new RemindersError('Invalid', `${String(date)} isn't a valid Date.`)
  }
  return date.getTime()
}

const fromAlarm = (alarm: ReminderAlarm): NativeReminderAlarm => ({
  ...(alarm.relativeOffset !== undefined ? { relativeOffset: alarm.relativeOffset } : {}),
  ...(alarm.absoluteDate !== undefined ? { absoluteDate: time(alarm.absoluteDate) } : {})
})

const fromDetails = (details: ReminderDetails): NativeReminderDetails => {
  // `null` asks native to empty the field; `undefined` leaves it alone.
  const clear: ReminderField[] = []
  if (details.notes === null) clear.push('notes')
  if (details.url === null) clear.push('url')
  if (details.startDate === null) clear.push('startDate')
  if (details.dueDate === null) clear.push('dueDate')
  return {
    ...(details.listId !== undefined ? { listId: details.listId } : {}),
    ...(details.title !== undefined ? { title: details.title } : {}),
    ...(typeof details.notes === 'string' ? { notes: details.notes } : {}),
    ...(typeof details.url === 'string' ? { url: details.url } : {}),
    ...(details.startDate != null ? { startDate: time(details.startDate) } : {}),
    ...(details.dueDate != null ? { dueDate: time(details.dueDate) } : {}),
    ...(details.allDay !== undefined ? { allDay: details.allDay } : {}),
    ...(details.completed !== undefined ? { completed: details.completed } : {}),
    ...(details.priority !== undefined ? { priority: details.priority } : {}),
    ...(details.alarms !== undefined ? { alarms: details.alarms.map(fromAlarm) } : {}),
    ...(clear.length > 0 ? { clear } : {})
  }
}

// Availability and permissions

/** Whether this platform has a reminders store: true on iOS, false on Android. */
export const isAvailableAsync = async (): Promise<boolean> => {
  try {
    return getNative().isAvailable()
  } catch {
    return false
  }
}

/** Reminders access, without prompting. */
export const getRemindersPermissionsAsync = (): Promise<PermissionResponse> =>
  call((r) => r.getPermission()).then(toPermission)

/**
 * Asks for reminders access (full access on iOS 17 and later): the system
 * prompt when it can show one, then the state after the answer.
 */
export const requestRemindersPermissionsAsync = (): Promise<PermissionResponse> =>
  call((r) => r.requestPermission()).then(toPermission)

/** Same as {@link getRemindersPermissionsAsync}. */
export const getPermissionsAsync = getRemindersPermissionsAsync

/** Same as {@link requestRemindersPermissionsAsync}. */
export const requestPermissionsAsync = requestRemindersPermissionsAsync

// Reminder lists

/** Every reminder list, as Expo's `getCalendarsAsync(EntityTypes.REMINDER)`. */
export const getReminderListsAsync = (): Promise<ReminderList[]> =>
  call((r) => r.getReminderLists()).then((lists) => lists.map(toList))

/** The list new reminders go to. Rejects with `ListNotFound` when there's none. */
export const getDefaultReminderListAsync = (): Promise<ReminderList> =>
  call((r) => r.getDefaultReminderList()).then(toList)

/** Creates a reminder list in the default list's account (or a local or CalDAV one). */
export const createReminderListAsync = (list: NewReminderList): Promise<ReminderList> =>
  call((r) =>
    r.createReminderList({ title: list.title, ...(list.color !== undefined ? { color: list.color } : {}) })
  ).then(toList)

/** Deletes a reminder list and its reminders. */
export const deleteReminderListAsync = (id: string): Promise<void> => call((r) => r.deleteReminderList(id))

// Reminders

/** Reminders matching `query`: incomplete ones in every list by default. */
export const getRemindersAsync = (query: ReminderQuery = {}): Promise<Reminder[]> =>
  call((r) =>
    r.getReminders({
      status: query.status ?? 'incomplete',
      listIds: [...(query.listIds ?? [])],
      ...(query.startDate !== undefined ? { startDate: time(query.startDate) } : {}),
      ...(query.endDate !== undefined ? { endDate: time(query.endDate) } : {})
    })
  ).then((reminders) => reminders.map(toReminder))

/** One reminder. */
export const getReminderAsync = (id: string): Promise<Reminder> => call((r) => r.getReminder(id)).then(toReminder)

/** Saves a new reminder, in the default list unless `listId` says otherwise, and returns it. */
export const createReminderAsync = (reminder: NewReminder): Promise<Reminder> =>
  call((r) => r.createReminder(fromDetails(reminder))).then(toReminder)

/** Changes a reminder's fields and returns it; `{ completed: true }` completes it. */
export const updateReminderAsync = (id: string, details: ReminderDetails): Promise<Reminder> =>
  call((r) => r.updateReminder(id, fromDetails(details))).then(toReminder)

/** Deletes a reminder. */
export const deleteReminderAsync = (id: string): Promise<void> => call((r) => r.deleteReminder(id))

// Changes

/**
 * Calls `listener` when the reminders store changes, in this app or another:
 * iOS's `EKEventStoreChanged`, which also fires for calendar changes, since
 * EventKit keeps events and reminders in one store. Re-read what you show
 * when it fires. Returns a function that removes the listener.
 *
 * On Android, which has no reminders store, the listener never fires.
 */
export const addRemindersChangeListener = (listener: () => void): (() => void) => {
  let subscription: ReturnType<RemindersModule['addChangeListener']> | undefined
  try {
    subscription = getNative().addChangeListener(listener)
  } catch (error) {
    const mapped = toRemindersError(error)
    if (mapped.code !== 'Unsupported') throw mapped
  }
  let removed = false
  return () => {
    if (removed) return
    removed = true
    subscription?.remove()
  }
}
