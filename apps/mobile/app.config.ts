import type { ExpoConfig, ConfigContext } from "expo/config";
import { withAndroidManifest } from "@expo/config-plugins";

const withDevApiCleartext = (config: ExpoConfig): ExpoConfig =>
  withAndroidManifest(config, (mod) => {
    const allowDevHttp = process.env.NKA_ALLOW_DEV_HTTP === "1";
    mod.modResults.manifest.application?.forEach((application) => {
      if (allowDevHttp) application.$["android:usesCleartextTraffic"] = "true";
      else delete application.$["android:usesCleartextTraffic"];
    });
    return mod;
  });

export default ({ config }: ConfigContext): ExpoConfig => withDevApiCleartext({
  ...config,
  // Official Android/iOS display and store-facing app name; keep technical identity unchanged.
  name: "Niaga Kita",
  slug: "nka-dms",
  version: "0.1.2",
  orientation: "portrait",
  scheme: "nka-dms",
  userInterfaceStyle: "automatic",
  newArchEnabled: true,
  icon: "./assets/app-icon.png",
  splash: {
    image: "./assets/NKA-Logo-Resmi.png",
    resizeMode: "contain",
    backgroundColor: "#064e3b",
  },
  plugins: [
    "expo-router",
    ["@maplibre/maplibre-react-native", { ios: { nativeVersion: "6.31.0" } }],
    "expo-secure-store",
    "expo-sqlite",
    ["expo-camera", { cameraPermission: "Niaga Kita memerlukan kamera untuk dokumentasi kunjungan dan transaksi." }],
    ["expo-image-picker", {
      cameraPermission: "Niaga Kita memerlukan kamera untuk mengambil foto bukti kunjungan dan transaksi.",
      photosPermission: "Niaga Kita memerlukan akses foto untuk memilih bukti kunjungan dan transaksi.",
    }],
    ["expo-location", { locationWhenInUsePermission: "Niaga Kita memerlukan lokasi untuk kunjungan dan navigasi Sales." }],
    "expo-local-authentication",
    "expo-background-task",
    "expo-task-manager",
  ],
  ios: {
    bundleIdentifier: "com.niaga.kitaabadi.dms",
    buildNumber: "3",
    supportsTablet: true,
    icon: "./assets/app-icon.png",
    infoPlist: {
      NSAppTransportSecurity: {
        NSAllowsLocalNetworking: true,
        NSExceptionDomains: {
          "kmsit.localhost": { NSIncludesSubdomains: true, NSExceptionAllowsInsecureHTTPLoads: false },
          localhost: { NSExceptionAllowsInsecureHTTPLoads: true },
        },
      },
      CFBundleDisplayName: "Niaga Kita",
      NSCameraUsageDescription: "Niaga Kita memerlukan kamera untuk mengambil foto bukti kunjungan dan transaksi.",
      NSFaceIDUsageDescription: "Allow Niaga Kita to use Face ID",
      NSLocationAlwaysAndWhenInUseUsageDescription: "Allow Niaga Kita to access your location",
      NSLocationAlwaysUsageDescription: "Allow Niaga Kita to access your location",
      NSMicrophoneUsageDescription: "Allow Niaga Kita to access your microphone",
      NSPhotoLibraryUsageDescription: "Niaga Kita memerlukan akses foto untuk memilih bukti kunjungan dan transaksi.",
      UIBackgroundModes: ["fetch", "processing"],
      BGTaskSchedulerPermittedIdentifiers: ["com.expo.modules.backgroundtask.processing"],
    },
  },
  android: {
    package: "com.niaga.kitaabadi.dms",
    versionCode: 3,
    icon: "./assets/app-icon.png",
    adaptiveIcon: { backgroundColor: "#064e3b", foregroundImage: "./assets/app-icon-foreground.png" },
  },
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "",
    router: { origin: false },
  },
});
