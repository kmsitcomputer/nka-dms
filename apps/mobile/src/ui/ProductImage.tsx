import { resolveMobileStyle } from "../theme/resolveMobileStyle";
import { useEffect, useRef, useState } from "react";
import { Image as ExpoImage } from "expo-image";
import { Pressable, StyleProp, StyleSheet, Text, type ImageStyle, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { API_BASE, getToken } from "../api";

// A catalog/return picker can mount many product thumbnails at once. Share the
// SecureStore read while it is in flight instead of starting one native read
// per image; the value is deliberately not retained after the read completes
// so a later login change cannot leave a stale bearer token in memory.
let tokenRead: Promise<string | null> | null = null;

function readImageToken() {
  if (!tokenRead) {
    tokenRead = getToken().finally(() => { tokenRead = null; });
  }
  return tokenRead;
}

type ProductImageProps = {
  fileId: string | null;
  name: string;
  style: StyleProp<ImageStyle>;
};

/** Authenticated product media renderer shared by catalog, checkout and dashboards. */
export function ProductImage({ fileId, name, style }: ProductImageProps) {
  const [token, setToken] = useState<string | null>(null);
  const [failedFileId, setFailedFileId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    void readImageToken().then((value) => {
      if (active) setToken(value);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setFailedFileId(null);
    setAttempt(0);
  }, [fileId, token]);

  useEffect(() => () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
  }, []);

  const retry = () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    setFailedFileId(null);
    setAttempt(0);
  };

  if (fileId && token && failedFileId !== fileId) {
    return (
      <ExpoImage
        source={{
          uri: `${API_BASE}/api/v1/files/${encodeURIComponent(fileId)}/download`,
          headers: { Authorization: `Bearer ${token}` },
          cacheKey: `product-photo-${fileId}-retry-${attempt}`,
        }}
        accessibilityLabel={`Foto ${name}`}
        contentFit="contain"
        cachePolicy="disk"
        transition={120}
        onError={() => {
          if (attempt < 2) {
            if (retryTimer.current) clearTimeout(retryTimer.current);
            retryTimer.current = setTimeout(() => setAttempt((current) => current + 1), attempt === 0 ? 350 : 900);
          } else {
            setFailedFileId(fileId);
          }
        }}
        style={style}
      />
    );
  }

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Coba muat ulang foto produk ${name}`} onPress={retry} style={[style as StyleProp<ViewStyle>, resolveMobileStyle(styles.fallback)]}>
      <Ionicons name="refresh-outline" size={20} color="#647b70" />
      <Text style={resolveMobileStyle(styles.retryLabel)}>Coba lagi</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: "#f8fafc" },
  retryLabel: { color: "#647b70", fontSize: 8, fontWeight: "700" },
});
