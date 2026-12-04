# nitro-ui-reminders

A NitroUI module (Nitro HybridObject) for iOS reminders through EventKit. Android builds but has no reminders store, so its Kotlin implementation rejects every call with `[Unsupported]`. Two parts:

- `package/`: the published npm package. Spec in `src/Reminders.nitro.ts`, public Promise API in `src/index.ts`, Swift in `ios/`, Kotlin in `android/` (package `com.margelo.nitro.nitroui.reminders`), Nitrogen output in `nitrogen/generated/` (committed and shipped).
- `example/`: a NitroUI app (created with `create-nitro-ui@0.3.0`) whose one screen calls the whole API. It depends on the package through `"nitro-ui-reminders": "file:../package"`.

## Regenerate Nitrogen

After changing the spec or `nitro.json`:

```sh
cd package
bun install
bun run specs        # nitrogen . --out nitrogen/generated
```

Commit `nitrogen/generated`. The C++ namespace is `nitroui::reminders`, the Swift/C++ module and Android library `NitroReminders`; keep these package-specific so they can't clash with other modules or apps. Never edit generated files by hand.

Native failures start with a `[Code]` (`PermissionDenied`, `ListNotFound`, `ReminderNotFound`, `ReadOnly`, `Invalid`, `Unsupported`, `Failed`) that `src/index.ts` turns into a `RemindersError`. Keep the codes in step on both sides.

## Typecheck

```sh
cd package && bun run typecheck
cd example && bun run typecheck
```

## Build the example

Bun copies `file:` dependencies, so after changing anything in `package/`, refresh the example's copy first:

```sh
cd example
rm -rf node_modules/nitro-ui-reminders && bun install   # also runs nitro-ui prepare
bun run nitro-ui ios --build-only
bun run nitro-ui android --build-only
```

Builds are large (about 13 GB). Remove the output when done: `example/.nitro/build`, `example/.nitro/android`, `example/android/app/build`, `example/android/.gradle`, `example/ios/build`, and `~/Library/Developer/Xcode/DerivedData/RemindersExample-*` (or `NitroUI-*`).

## Native setup

The example carries the setup the README documents: `NSRemindersFullAccessUsageDescription` and `NSRemindersUsageDescription` in `example/ios/NitroUI/Info.plist`. Android needs nothing. Keep the README and the example in step.

## Release

`package/README.md` and `package/LICENSE` are copies of the root files: copy them again before publishing. Check the tarball with `cd package && npm pack --dry-run`.
