// One screen that calls every nitro-ui-reminders function and prints the
// outcome, newest first. With access it also watches for changes, so edits
// in the Reminders app show up here. Android has no reminders store, so
// there every button prints `Unsupported`.
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addRemindersChangeListener,
  createReminderAsync,
  createReminderListAsync,
  deleteReminderAsync,
  deleteReminderListAsync,
  getDefaultReminderListAsync,
  getReminderAsync,
  getReminderListsAsync,
  getRemindersAsync,
  getRemindersPermissionsAsync,
  isAvailableAsync,
  RemindersError,
  requestRemindersPermissionsAsync,
  updateReminderAsync,
  type PermissionResponse,
  type Reminder
} from 'nitro-ui-reminders'
import {
  ScrollView,
  ScrollViewContent,
  TapGestureRecognizer,
  Text,
  useColorScheme,
  useSafeAreaInsets,
  View
} from 'nitro-ui-renderer'

const time = (date: Date) => date.toTimeString().slice(0, 5)
const day = (date: Date) => date.toDateString().slice(0, 10)
const describeReminder = (reminder: Reminder) =>
  `"${reminder.title}"` +
  (reminder.dueDate
    ? `, due ${day(reminder.dueDate)}${reminder.allDay ? '' : ` ${time(reminder.dueDate)}`}`
    : ', no due date') +
  (reminder.priority !== 'none' ? `, ${reminder.priority} priority` : '') +
  (reminder.alarms.length > 0 ? `, ${reminder.alarms.length} alarm${reminder.alarms.length > 1 ? 's' : ''}` : '') +
  (reminder.url ? ', with URL' : '') +
  (reminder.completed ? `, done${reminder.completionDate ? ` ${time(reminder.completionDate)}` : ''}` : '')

/** `days` from today at `hour`:00 local time. */
const at = (days: number, hour: number) => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  date.setHours(hour, 0, 0, 0)
  return date
}

const describeError = (error: unknown) =>
  error instanceof RemindersError ? `${error.code}: ${error.message}` : String(error)

const describePermission = ({ status, canAskAgain }: PermissionResponse) =>
  `${status}${canAskAgain ? '' : " (can't ask again)"}`

function Button({ label, onPress }: { label: string; onPress: (() => void) | undefined }) {
  const gestures = useMemo(() => {
    if (!onPress) return []
    const tap = new TapGestureRecognizer()
    tap.onTap = onPress
    return [tap]
  }, [onPress])
  return (
    <View
      layout={{ paddingVertical: 12, paddingHorizontal: 20, alignItems: 'center' }}
      style={{ cornerRadius: 12, background: 'rgba(120, 120, 128, 0.16)', opacity: onPress ? 1 : 0.5 }}
      gestureRecognizers={gestures}
    >
      <Text fontSize={17} color="#007AFF">{label}</Text>
    </View>
  )
}

function Section({ title }: { title: string }) {
  return (
    <Text fontSize={13} color="#8E8E93" layout={{ marginTop: 8 }}>
      {title.toUpperCase()}
    </Text>
  )
}

export function App() {
  const colorScheme = useColorScheme()
  const insets = useSafeAreaInsets()
  const label = colorScheme === 'dark' ? 'white' : 'black'
  const [lines, setLines] = useState<string[]>([])
  const [available, setAvailable] = useState<boolean>()
  const [watching, setWatching] = useState(false)
  const [changes, setChanges] = useState(0)
  const [listId, setListId] = useState<string>()
  const [reminderId, setReminderId] = useState<string>()

  const log = useCallback((...added: string[]) => setLines((current) => [...added, ...current].slice(0, 12)), [])

  /** Runs one action; prints its outcome, or its typed error. */
  const run = (name: string, action: () => Promise<string | string[]>) => () => {
    action().then(
      (out) => log(...(Array.isArray(out) ? out : [out])),
      (error: unknown) => log(`${name}: ${describeError(error)}`)
    )
  }

  // Only check access where there's a store; Android would reject with Unsupported.
  useEffect(() => {
    isAvailableAsync()
      .then(async (isAvailable) => {
        setAvailable(isAvailable)
        if (!isAvailable) {
          log('Reminders are unavailable on this platform (no system store).')
          return
        }
        log('Reminders are available.')
        const response = await getRemindersPermissionsAsync()
        setWatching(response.granted)
        log(`Access: ${describePermission(response)}.`)
      })
      .catch((error: unknown) => log(`Access: ${describeError(error)}`))
  }, [log])

  // Watch for changes while the app has access.
  useEffect(() => {
    if (!watching) return undefined
    try {
      return addRemindersChangeListener(() => setChanges((count) => count + 1))
    } catch (error) {
      log(`Change listener: ${describeError(error)}`)
      return undefined
    }
  }, [watching, log])

  const access = (request: boolean) =>
    run('Access', async () => {
      const response = request ? await requestRemindersPermissionsAsync() : await getRemindersPermissionsAsync()
      setWatching(response.granted)
      return `${request ? 'Requested' : 'Checked'} access: ${describePermission(response)}.`
    })

  const withReminder = (handler: (id: string) => () => void) => (reminderId === undefined ? undefined : handler(reminderId))
  const saved = (verb: string, reminder: Reminder) => {
    setReminderId(reminder.id)
    return `${verb} ${describeReminder(reminder)}.`
  }

  return (
    <ScrollView layout={{ flex: 1 }}>
      <ScrollViewContent
        layout={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20, paddingHorizontal: 20, gap: 10 }}
      >
        <Text fontSize={28} color={label}>Reminders</Text>
        <Text fontSize={15} color="#8E8E93">
          EventKit on iOS. Android has no reminders store, so every action there fails with Unsupported. Outcomes
          appear below, newest first.
        </Text>
        <Text fontSize={15} color={label}>
          {available === false
            ? 'Unavailable on this platform.'
            : watching
            ? `Watching for changes: ${changes} so far.`
            : 'Not watching for changes (needs access).'}
        </Text>
        <View layout={{ marginVertical: 6, gap: 4 }}>
          {(lines.length === 0 ? ['Nothing yet.'] : lines).map((line, index) => (
            <Text key={`${index}-${line}`} fontSize={15} color={index === 0 ? label : '#8E8E93'}>
              {line}
            </Text>
          ))}
        </View>

        <Section title="Access" />
        <Button
          label="Check availability"
          onPress={run('Availability', async () => `Available: ${await isAvailableAsync()}.`)}
        />
        <Button label="Check access" onPress={access(false)} />
        <Button label="Request access" onPress={access(true)} />

        <Section title="Lists" />
        <Button
          label="List reminder lists"
          onPress={run('Lists', async () => {
            const lists = await getReminderListsAsync()
            return [
              `Reminder lists: ${lists.length}.`,
              ...lists.slice(0, 6).map((l) =>
                `  ${l.title} (${l.sourceName})${l.allowsModifications ? '' : ', read-only'}${l.isDefault ? ', default' : ''}`
              )
            ]
          })}
        />
        <Button
          label="Show the default list"
          onPress={run('Default list', async () => {
            const list = await getDefaultReminderListAsync()
            return `Default list: "${list.title}" (${list.sourceName}, ${list.color}).`
          })}
        />
        <Button
          label="Create the demo list"
          onPress={listId === undefined
            ? run('Create list', async () => {
              const list = await createReminderListAsync({ title: 'nitro-ui-reminders demo', color: '#AF52DE' })
              setListId(list.id)
              return `Created list "${list.title}" in ${list.sourceName}.`
            })
            : undefined}
        />
        <Button
          label="Delete the demo list"
          onPress={listId === undefined
            ? undefined
            : run('Delete list', async () => {
              await deleteReminderListAsync(listId)
              setListId(undefined)
              setReminderId(undefined)
              return 'Deleted the demo list and its reminders.'
            })}
        />

        <Section title={listId === undefined ? 'Reminders (default list)' : 'Reminders (demo list)'} />
        <Button
          label="Create a reminder due tomorrow"
          onPress={run('Create reminder', async () =>
            // Due tomorrow at 09:00, high priority, an alarm a quarter of an hour before.
            // Without the demo list it goes to the default one.
            saved(
              'Created',
              await createReminderAsync({
                ...(listId !== undefined ? { listId } : {}),
                title: 'nitro-ui-reminders demo reminder',
                notes: 'Made by the nitro-ui-reminders example.',
                url: 'https://github.com/jonstuebe/nitro-ui-reminders',
                dueDate: at(1, 9),
                priority: 'high',
                alarms: [{ relativeOffset: -15 }]
              })
            ))}
        />
        <Button
          label="List incomplete reminders"
          onPress={run('Incomplete', async () => {
            const reminders = await getRemindersAsync({
              status: 'incomplete',
              ...(listId !== undefined ? { listIds: [listId] } : {})
            })
            return [`Incomplete: ${reminders.length}.`, ...reminders.slice(0, 6).map((r) => `  ${describeReminder(r)}`)]
          })}
        />
        <Button
          label="List reminders completed today"
          onPress={run('Completed', async () => {
            const reminders = await getRemindersAsync({
              status: 'completed',
              startDate: new Date(Date.now() - 24 * 60 * 60_000),
              endDate: new Date(Date.now() + 60_000),
              ...(listId !== undefined ? { listIds: [listId] } : {})
            })
            return [`Completed today: ${reminders.length}.`, ...reminders.slice(0, 6).map((r) => `  ${describeReminder(r)}`)]
          })}
        />
        <Button
          label="Get the reminder"
          onPress={withReminder((id) => run('Get reminder', async () => `Got ${describeReminder(await getReminderAsync(id))}.`))}
        />
        <Button
          label="Complete the reminder"
          onPress={withReminder((id) =>
            run('Complete', async () => saved('Completed', await updateReminderAsync(id, { completed: true })))
          )}
        />
        <Button
          label="Move and rename the reminder"
          onPress={withReminder((id) =>
            // Renamed, due the day after tomorrow as a whole day, low priority, URL removed.
            run('Update', async () =>
              saved(
                'Updated',
                await updateReminderAsync(id, {
                  title: 'nitro-ui-reminders demo reminder (moved)',
                  dueDate: at(2, 0),
                  allDay: true,
                  priority: 'low',
                  url: null
                })
              ))
          )}
        />
        <Button
          label="Delete the reminder"
          onPress={withReminder((id) =>
            run('Delete reminder', async () => {
              await deleteReminderAsync(id)
              setReminderId(undefined)
              return 'Deleted the reminder.'
            })
          )}
        />

        <Section title="Typed failures" />
        <Button
          label="Get a missing reminder (fails)"
          onPress={run('Missing reminder', async () =>
            `Unexpectedly found ${describeReminder(await getReminderAsync('missing-reminder'))}.`)}
        />
        <Button
          label="Create in a missing list (fails)"
          onPress={run('Missing list', async () =>
            `Unexpectedly created ${describeReminder(await createReminderAsync({ listId: 'missing-list', title: 'Nowhere' }))}.`)}
        />
        <Button
          label="Create a reminder that starts after it's due (fails)"
          onPress={run('Backwards reminder', async () => {
            const reminder = await createReminderAsync({ title: 'Backwards', startDate: at(2, 9), dueDate: at(1, 9) })
            return `Unexpectedly created ${describeReminder(reminder)}.`
          })}
        />
      </ScrollViewContent>
    </ScrollView>
  )
}
