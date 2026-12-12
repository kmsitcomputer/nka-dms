import * as SecureStore from "expo-secure-store";
import { Alert } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import { authenticateBiometric } from "./fieldTools";

const ENABLED_KEY = "nka_biometric_unlock_enabled";
const SETUP_SEEN_KEY = "nka_biometric_setup_seen";

export async function isBiometricUnlockEnabled() {
  return (await SecureStore.getItemAsync(ENABLED_KEY)) === "1";
}

/** Offer the optional post-password-login device unlock described by GAP-058. */
export async function offerBiometricUnlockSetup() {
  try {
    if (await SecureStore.getItemAsync(SETUP_SEEN_KEY)) return;
    const [available, enrolled] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ]);
    if (!available || !enrolled) {
      await SecureStore.setItemAsync(SETUP_SEEN_KEY, "1");
      return;
    }
    const enabled = await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (value: boolean) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      Alert.alert(
        "Aktifkan biometrik",
        "Setelah login dengan password ini, Anda dapat membuka sesi Niaga Kita dengan biometrik perangkat.",
        [
          { text: "Nanti", style: "cancel", onPress: () => finish(false) },
          { text: "Aktifkan", onPress: () => finish(true) },
        ],
        { cancelable: true, onDismiss: () => finish(false) },
      );
    });
    if (enabled) {
      try {
        await enableBiometricUnlock();
        Alert.alert("Biometrik aktif", "Login password berikutnya akan dapat memakai autentikasi biometrik di perangkat ini.");
      } catch {
        Alert.alert("Biometrik belum aktif", "Login dengan password tetap tersedia. Anda dapat mencoba lagi nanti.");
      }
    }
    await SecureStore.setItemAsync(SETUP_SEEN_KEY, "1");
  } catch {
    // Biometrics are optional; unsupported APIs never make password login fail.
  }
}

export async function enableBiometricUnlock() {
  await authenticateBiometric("Aktifkan biometrik untuk membuka sesi Niaga Kita");
  await SecureStore.setItemAsync(ENABLED_KEY, "1");
  await SecureStore.setItemAsync(SETUP_SEEN_KEY, "1");
}

export async function authenticateBiometricUnlock() {
  return authenticateBiometric("Buka sesi Niaga Kita");
}
