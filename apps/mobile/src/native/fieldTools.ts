import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as LocalAuthentication from "expo-local-authentication";
import * as Location from "expo-location";
import * as FileSystem from "expo-file-system";
import { Camera } from "expo-camera";
import { Platform } from "react-native";

export type PermissionSnapshot = {
  camera: string;
  location: string;
  media: string;
  biometric: { available: boolean; enrolled: boolean };
};

export async function readPermissionSnapshot(): Promise<PermissionSnapshot> {
  const [cam, loc, media, bio] = await Promise.all([
    Camera.getCameraPermissionsAsync(),
    Location.getForegroundPermissionsAsync(),
    ImagePicker.getMediaLibraryPermissionsAsync(),
    LocalAuthentication.getEnrolledLevelAsync(),
  ]);
  const hw = await LocalAuthentication.hasHardwareAsync();
  return {
    camera: cam.status,
    location: loc.status,
    media: media.status,
    biometric: { available: hw, enrolled: bio !== LocalAuthentication.SecurityLevel.NONE },
  };
}

export async function requestFieldPermissions() {
  const camera = await Camera.requestCameraPermissionsAsync();
  const location = await Location.requestForegroundPermissionsAsync();
  const media = await ImagePicker.requestMediaLibraryPermissionsAsync();
  return { camera: camera.status, location: location.status, media: media.status };
}

export async function capturePhotoUri() {
  // Ask through the same native module that presents the iOS system camera
  // picker. This keeps the permission check and camera presentation on one
  // AVFoundation/ImagePicker path; CameraView remains the in-app fallback.
  let camera = await ImagePicker.getCameraPermissionsAsync();
  if (camera.status !== "granted" && camera.canAskAgain) {
    camera = await ImagePicker.requestCameraPermissionsAsync();
  }
  if (camera.status !== "granted") throw new Error("Izin kamera ditolak.");
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchCameraAsync({ quality: 0.7, allowsEditing: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/camera not available on simulator/i.test(message)) {
      throw new Error("Kamera tidak tersedia di iPhone Simulator. Uji kamera memerlukan iPhone fisik. Di simulator, gunakan tombol Galeri.");
    }
    throw error;
  }
  if (result.canceled) return null;
  const uri = result.assets[0]?.uri;
  return uri ? persistPhotoUri(uri) : null;
}

export async function persistPhotoUri(uri: string) {
  const root = FileSystem.documentDirectory;
  if (!root) throw new Error("Penyimpanan foto lokal tidak tersedia.");
  const directory = `${root}field-photos/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const extension = uri.match(/\.(jpe?g|png|webp)(?:[?#]|$)/i)?.[1]?.toLowerCase() ?? "jpg";
  const target = `${directory}photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
  await FileSystem.copyAsync({ from: uri, to: target });
  return target;
}

export type PickedPhoto = { uri: string; mimeType: string; fileName: string };

function supportedImageMime(mimeType: string | null | undefined, fileName: string) {
  if (mimeType === "image/jpeg" || mimeType === "image/png" || mimeType === "image/webp") return mimeType;
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  return "image/jpeg";
}

export async function pickGalleryPhoto(): Promise<PickedPhoto | null> {
  if (Platform.OS === "ios") {
    let permission = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (permission.status !== "granted") {
      permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    }
    if (permission.status !== "granted") throw new Error("Izin galeri foto ditolak.");
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      quality: 0.7,
      selectionLimit: 1,
    });
    if (result.canceled) return null;
    const asset = result.assets[0];
    if (!asset?.uri) return null;
    const fileName = asset.fileName ?? `nka-photo-${Date.now()}.jpg`;
    return {
      uri: await persistPhotoUri(asset.uri),
      mimeType: supportedImageMime(asset.mimeType, fileName),
      fileName,
    };
  }

  // The Android emulator's Photo Picker may return an empty URI with the
  // current Expo ImagePicker contract. Use the system document picker there.
  const result = await DocumentPicker.getDocumentAsync({ type: "image/*", copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset?.uri) return null;
  return {
    uri: await persistPhotoUri(asset.uri),
    mimeType: supportedImageMime(asset.mimeType, asset.name),
    fileName: asset.name,
  };
}

export async function pickGalleryUri() {
  return (await pickGalleryPhoto())?.uri ?? null;
}

export async function readCurrentPosition() {
  let location = await Location.getForegroundPermissionsAsync();
  if (location.status !== "granted") location = await Location.requestForegroundPermissionsAsync();
  if (location.status !== "granted") throw new Error("Izin lokasi ditolak.");
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let position: Location.LocationObject;
  try {
    position = await Promise.race([
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        mayShowUserSettingsDialog: true,
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("GPS belum mendapatkan posisi baru. Periksa layanan lokasi lalu coba lagi.")), 15000);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy: position.coords.accuracy,
    capturedAt: new Date(position.timestamp).toISOString(),
  };
}

export async function authenticateBiometric(reason = "Konfirmasi identitas Sales") {
  const hw = await LocalAuthentication.hasHardwareAsync();
  if (!hw) throw new Error("Biometrik tidak tersedia pada perangkat ini.");
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  if (!enrolled) throw new Error("Biometrik belum terdaftar pada perangkat.");
  const result = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: "Batal" });
  if (!result.success) throw new Error("Autentikasi biometrik dibatalkan.");
  return true;
}
