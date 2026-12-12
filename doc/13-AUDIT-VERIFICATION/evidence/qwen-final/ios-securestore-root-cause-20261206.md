# iOS SecureStore root cause — 2026-12-06 (Asia/Jakarta)

## What the registers said

CP-134 / CP-144 recorded "Fresh login belum diterima", "SecureStore token persistence gagal
pada pengujian sebelumnya", "Keychain entitlement belum efektif", "Apple code-sign identity
yang valid belum ditemukan pada Mac". No iOS install, launch or authenticated workflow had
been claimed by the earlier evidence.

## What this takeover established

### 1. The Release build was failing for two unrelated reasons, both now fixed

**a. CocoaPods had never been installed completely.** `apps/mobile/ios/Pods` held 15
directories and no `ExpoSQLite` target support files, while `Podfile.lock` listed 89 pods.
`SQLiteModule.swift` therefore could not resolve the `exsqlite3_*` symbols that
`node_modules/expo-sqlite/vendor/sqlite3/sqlite3.c` defines, and `xcodebuild` exited 65.
The earlier workaround set `SWIFT_ENABLE_EXPLICIT_MODULES=NO` on a target that was not
installed at all, so it could not have worked.

Fix: `pod install` (89/89 pods, `Pods/Manifest.lock` matches `Podfile.lock`,
`Pods/Target Support Files/ExpoSQLite/ExpoSQLite.modulemap` present).

**b. A regression introduced by this takeover.** `query-string` had been removed from
`apps/mobile/package.json` as an "unused direct dependency". Our source does not import it,
but `expo-router/build/fork/getPathFromState.js` does, and expo-router does not declare it in
its own dependencies — the app's direct entry was the only thing satisfying the import through
hoisting. Metro failed with `Unable to resolve module query-string`. Reverted; `^7.1.3` restored.

After both fixes: **`** BUILD SUCCEEDED **`, xcodebuild exit 0** (Release, iphonesimulator,
iPhone 17 Pro, ARCHS=x86_64).

### 2. Fresh install and launch verified

`simctl uninstall` → `simctl install` → `simctl launch` produced PID 6978 with no JS fatal
error in the process log, and the login screen rendered correctly: official logo lockup only,
no duplicated company name / field / motto, `Username / Email / HP`, password with eye toggle,
`Masuk`, `Lupa password?`, and the caption `Login universal — role ditentukan setelah
autentikasi` (mandate §22 satisfied on iOS).

Screenshot: `ios-fresh-launch-20261206.png`

### 3. The SecureStore failure has an exact cause, and it is not a SecureStore bug

Driving the simulator UI (AppleScript clicks landed on `text field 1 of group 4` and
`group 5`; username pasted from the simulator pasteboard, password typed) and submitting
produced, on screen:

> **Error**
> Calling the 'setValueWithKeyAsync' function has failed
> → Caused by: A required entitlement isn't present.

Screenshot: `ios-fresh-login-after-submit-20261206.png`

The matching system log line:

```
error:[-34018] Error Domain=NSOSStatusErrorDomain Code=-34018
"Client has neither application-identifier nor keychain-access-groups entitlements"
```

and `codesign -d --entitlements` on the built bundle:

```
NKADMS.app: code object is not signed at all
```

**Root cause:** the build was run with `CODE_SIGNING_ALLOWED=NO`. An unsigned simulator
binary carries no `application-identifier` and no `keychain-access-groups`, so securityd
refuses every SecItem operation and `expo-secure-store` cannot write. The backend login
itself succeeded — the app had a token in hand and failed only when storing it.

**Consequences for how this was previously described:**

- It was never a defect in SecureStore, in the auth response, or in the token shape.
- It does **not** require a paid Apple Developer account. Simulator signing is local.
- The correct fix is to build the simulator target with signing enabled and an ad-hoc
  identity (`CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY="-"`), which supplies the
  `application-identifier` without any developer profile. A real identity is still needed
  only for physical-device installs and App Store submission.

`security find-identity -v -p codesigning` reports **0 valid identities found** on this Mac,
which remains true and still blocks physical-device acceptance — but it is not what blocked
the simulator.

## Status

CP-134 / CP-144 stay PARTIAL. What changed is the blocker: from "persistence gagal,
penyebab tidak diketahui" to a specific, reproducible build-configuration cause with a named
fix. The ad-hoc-signed Release build and the fresh-login → restart → re-open persistence test
are the remaining verification steps.
