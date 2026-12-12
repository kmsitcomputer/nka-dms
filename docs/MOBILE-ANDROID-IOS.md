# NKA-DMS Mobile — Android & iOS (DEV)

Nama resmi yang tampil pada perangkat Android/iOS adalah **Niaga Kita**. `NKA-DMS` hanya nama proyek/repository teknis. Application ID, bundle identifier, Expo slug/scheme, logo Niaga Kita Abadi dan motto **“Dari Kita, Oleh Kita dan Untuk Kita”** tetap dipertahankan.

## App identity

- Public app/display name: `Niaga Kita`.
- Android application ID and iOS bundle identifier: `com.niaga.kitaabadi.dms`.
- Expo slug and URL scheme remain `nka-dms`; these are technical identifiers.
- Company identity and approved logo remain Niaga Kita Abadi; motto remains “Dari Kita, Oleh Kita dan Untuk Kita”.

## API URL

| Lingkungan | `EXPO_PUBLIC_API_URL` |
|------------|------------------------|
| iOS Simulator | default `http://127.0.0.1:19080` |
| Android Emulator | default `http://10.0.2.2:19080` |
| Perangkat + HTTPS DEV | `https://nkadms.kmsit.localhost` (sertifikat local harus trusted) |

Android memakai HTTP cleartext hanya untuk debug DEV emulator (script `npm run android` menyalakan flag konfigurasi `NKA_ALLOW_DEV_HTTP=1`). Build selain profil itu tidak mengizinkan cleartext; gunakan HTTPS untuk perangkat/release.

## Fitur mobile (parity Web inti)

| Tab | Fungsi |
|-----|--------|
| Beranda | Dashboard per role (data API) |
| Produk/Katalog | `/api/v1/pricing/catalog` |
| Pelanggan | `/api/v1/customers` (bukan Mitra) |
| Penjualan | Buat transaksi online + antre offline |
| Pesanan | `/api/v1/partner-orders` (+ klaim Sales) |
| Kunjungan | GPS, kamera, galeri, biometrik |
| Notifikasi | Daftar + read-all |
| Akun | Sinkron offline + konflik |

Tab **Kunjungan** memakai MapLibre Native (native module, bukan Expo Go) untuk menampilkan lokasi pelanggan, posisi Sales, dan polyline hasil optimasi rute backend. Peta terang memakai CARTO Positron; peta gelap memakai CARTO Dark Matter. Atribusi OpenStreetMap/CARTO ditampilkan di layar. Build simulator/perangkat memerlukan native rebuild setelah dependency MapLibre ditambahkan.

## iOS (Simulator, tanpa Metro)

```bash
export NODE_BINARY="$HOME/.local/node/node-v22.23.4-darwin-x64/bin/node"
export PATH="$(dirname "$NODE_BINARY"):$PATH"
cd apps/mobile
npx expo export:embed --platform ios --dev false
cd ios && pod install && xcodebuild -workspace NKADMS.xcworkspace -scheme NKADMS \
  -configuration Release -sdk iphonesimulator -destination 'platform=iOS Simulator,name=iPhone 17 Pro' build
```

`AppDelegate` memakai `main.jsbundle` jika ada (tidak wajib Metro).

## Android

```bash
export PATH="$HOME/.local/node/node-v22.23.4-darwin-x64/bin:$PATH"
cd apps/mobile
npx expo export:embed --platform android --dev false
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Gradle sudah memakai `bundleCommand = export:embed`.

## Login DEV

Lihat `docs/DEV-LOGIN-ACCOUNTS.md`. Password development dikelola di luar Git.

## Official mobile application name

The Owner-approved Android and iOS display name is **Niaga Kita**. The technical project/repository, Expo slug and URL scheme remain `NKA-DMS` / `nka-dms`; Android application ID and iOS bundle identifier remain `com.niaga.kitaabadi.dms`. Company name, approved logo and motto remain unchanged. Current-source native build evidence is in `doc/13-AUDIT-VERIFICATION/evidence/technical-completion-001/mobile-app-name-20261211.json`.
