# iOS entitlement attempt — what worked, what did not (2026-12-06)

## Established this round

1. `pod install` (89/89) fixed the `exsqlite3_*` compile failure. **BUILD SUCCEEDED**, exit 0.
2. Restoring `query-string` fixed the Metro resolution failure I had introduced.
3. Fresh uninstall → install → launch reaches the login screen with no JS fatal error.
4. Submitting a real login reaches the backend and obtains a token; the failure is at the
   SecureStore write: `setValueWithKeyAsync` → "A required entitlement isn't present",
   `OSStatus -34018`, and `codesign -d --entitlements` shows an empty `[Dict]`.

## Entitlement experiments and their results

| Attempt | Build | Embedded entitlements | App launches |
|---|---|---|---|
| `CODE_SIGNING_ALLOWED=NO` (original) | SUCCEEDS | empty | yes |
| `CODE_SIGN_IDENTITY="-"` + `application-identifier` + team-less `keychain-access-groups` | SUCCEEDS | **empty** | yes |
| Manual `codesign -f -s - --entitlements <application-identifier only>` | n/a | **embeds correctly** | **NO** — `SBMainWorkspace` denied |
| `CODE_SIGN_IDENTITY="-"` + `application-identifier` only, via xcodebuild | SUCCEEDS | **empty** | not re-tested |

## What this means

The team-less `keychain-access-groups` entry is not the only blocker. Even with a minimal,
valid, `plutil`-clean entitlements file containing just `application-identifier`, and with
`CODE_SIGN_ENTITLEMENTS = NKADMS/NKADMS.entitlements` confirmed present in **both** the Debug
and Release build configurations of `ios/NKADMS.xcodeproj/project.pbxproj`, an ad-hoc
`xcodebuild` pass still produces a binary with an empty entitlement dictionary.

Meanwhile signing the same bundle by hand does embed it — but re-signing only the outer bundle
invalidates the nested frameworks that were signed during the build, so the simulator refuses
to launch it. That path is a dead end and was reverted; the app was re-signed back to a
launchable state.

## Honest conclusion

**No iOS SecureStore PASS is claimed.** The root cause is correctly identified (unsigned
simulator binary → no `application-identifier` → securityd rejects SecItem), and the fix is
narrowly scoped to making Xcode actually apply the entitlements during an ad-hoc build. The
remaining unknown is why Xcode discards a valid entitlements file under `CODE_SIGN_IDENTITY="-"`.
Plausible next leads, none yet verified:

- Let Expo manage signing (`expo prebuild --clean` / `expo run:ios`) instead of hand-passing
  `CODE_SIGN_IDENTITY`, since the pbxproj is generated.
- Supply a dummy but well-formed 10-character application-identifier prefix together with
  `keychain-access-groups`, since a bare identifier without a team prefix may itself be rejected
  by Xcode's entitlement validation.
- Check whether a `PROVISIONING_PROFILE_SPECIFIER`/`DEVELOPMENT_TEAM` build setting is required
  for Xcode to sign with entitlements at all, even ad-hoc.

CP-134 and CP-144 stay PARTIAL with this recorded as the precise remaining step.
