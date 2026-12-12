import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { resolveMobileStyle } from "../src/theme/resolveMobileStyle";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  return (
    <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
      <View style={resolveMobileStyle(styles.card)}>
        <View style={resolveMobileStyle(styles.icon)}><Text style={resolveMobileStyle(styles.iconText)}>?</Text></View>
        <Text accessibilityRole="header" style={resolveMobileStyle(styles.title)}>Lupa password</Text>
        <Text style={resolveMobileStyle(styles.copy)}>
          Akun Niaga Kita dikelola oleh administrator cabang atau pusat. Hubungi Admin cabang Anda atau tim IT Pusat untuk reset password. Setelah direset, gunakan kredensial baru pada halaman masuk.
        </Text>
        <Pressable accessibilityRole="button" onPress={() => router.replace("/login")} style={resolveMobileStyle(styles.primary)}>
          <Text style={resolveMobileStyle(styles.primaryText)}>Kembali ke login</Text>
        </Pressable>
        <Text style={resolveMobileStyle(styles.footnote)}>Niaga Kita · akses akun dikelola organisasi</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", padding: 22, backgroundColor: "#ecfdf5" },
  card: { width: "100%", maxWidth: 480, alignSelf: "center", gap: 16, padding: 24, borderRadius: 24, borderWidth: 1, borderColor: "#b7dfcb", backgroundColor: "#ffffff" },
  icon: { width: 52, height: 52, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: "#dcfce7" },
  iconText: { color: "#047857", fontSize: 28, fontWeight: "900" },
  title: { color: "#064e3b", fontSize: 24, fontWeight: "900" },
  copy: { color: "#36594b", fontSize: 15, lineHeight: 23 },
  primary: { minHeight: 48, justifyContent: "center", alignItems: "center", borderRadius: 14, backgroundColor: "#08784f", paddingHorizontal: 18 },
  primaryText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  footnote: { color: "#718879", fontSize: 12, textAlign: "center" },
});
