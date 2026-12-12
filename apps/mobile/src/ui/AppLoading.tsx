import { resolveMobileStyle } from "../theme/resolveMobileStyle";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";

export function AppLoading({ label = "Memuat aplikasi…" }: { label?: string }) {
  return (
    <View style={resolveMobileStyle(styles.container)} accessibilityRole="progressbar" accessibilityLabel={label}>
      <Image source={require("../../assets/NKA-Logo-Resmi.png")} style={resolveMobileStyle(styles.logo)} resizeMode="contain" accessibilityLabel="Niaga Kita Abadi" />
      <ActivityIndicator color="#fbbf24" size="large" />
      <Text style={resolveMobileStyle(styles.label)}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, backgroundColor: "#064e3b" },
  logo: { width: 230, height: 116 },
  label: { color: "#ecfdf5", fontSize: 14, fontWeight: "600" },
});
