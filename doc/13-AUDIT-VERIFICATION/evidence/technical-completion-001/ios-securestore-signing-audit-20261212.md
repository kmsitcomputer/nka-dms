# iOS SecureStore and signing audit — 2026-12-12

## Findings

- Expo SecureStore is pinned through `Podfile.lock` to `expo-secure-store` 14.0.1. Its iOS implementation builds Keychain queries without setting `kSecAttrAccessGroup`, so iOS uses the app's default keychain access group.
- Both checked-in iOS project targets include an entitlements file with `keychain-access-groups` set to `$(AppIdentifierPrefix)$(PRODUCT_BUNDLE_IDENTIFIER)`. Both Debug and Release configurations reference that file. The bundle identifier remains `com.niaga.kitaabadi.dms`.
- The current-source iOS simulator build succeeded on 2026-12-12. The isolated simulator login reached the DEV API (HTTP 200), but token persistence failed with `errSecMissingEntitlement`. Inspection recorded an empty entitlement dictionary in the installed ad-hoc-signed app; the local Mac has zero valid Apple signing identities. The manually embedded restricted entitlement was rejected by the simulator. This reproduces a signing/output limitation; it does not show that the app requested a wrong access group or that SecureStore source is defective.
- Owner has already confirmed iOS login works on their app. This Mac-specific simulator result does not override that Owner evidence.

## Resolution and scope

No source entitlement or token-storage security setting was weakened. Do not use a less secure token store to mask the signing mismatch. Simulator build success is recorded separately from secure token persistence. Apple device/App Store signing and functional login acceptance remain outside this Mac's technical build evidence; neither a physical iPhone nor Apple Developer membership is required to mark the local implementation build complete.

References: [Apple `errSecMissingEntitlement`](https://developer.apple.com/documentation/security/errsecmissingentitlement?changes=_8), [Apple keychain access groups](https://developer.apple.com/documentation/Security/sharing-access-to-keychain-items-among-a-collection-of-apps), [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/).

Detailed current-source simulator evidence: `../imp011/cp134-ios-current-runtime/ios-securestore-fresh-login-validation-20261212.json`. Native implementation: `apps/mobile/ios/NKADMS/NKADMS.entitlements`, `ios/nkadms/nkadms.entitlements`, and `node_modules/expo-secure-store/ios/SecureStoreModule.swift`.
