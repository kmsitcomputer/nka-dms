import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "../src/api";
import { useSession } from "../src/session/SessionContext";
import { useMobileTheme } from "../src/theme/ThemeContext";
import { resolveMobileStyle } from "../src/theme/resolveMobileStyle";
import { ThemedActivityIndicator } from "../src/ui/ThemedActivityIndicator";

type Profile = { id: string; legalName: string; tradeName: string; tagline: string; motto: string; npwp: string | null; address: string | null; phone: string | null; email: string | null };
type Form = Omit<Profile, "id">;
const empty: Form = { legalName: "", tradeName: "", tagline: "", motto: "", npwp: "", address: "", phone: "", email: "" };
const toForm = (value: Profile): Form => ({ legalName:value.legalName??"",tradeName:value.tradeName??"",tagline:value.tagline??"",motto:value.motto??"",npwp:value.npwp??"",address:value.address??"",phone:value.phone??"",email:value.email??"" });
const fields: { key: keyof Form; label: string; multiline?: boolean; keyboard?: "email-address" | "phone-pad" }[] = [
  { key: "legalName", label: "Nama badan hukum" }, { key: "tradeName", label: "Nama dagang" },
  { key: "tagline", label: "Tagline" }, { key: "motto", label: "Moto" },
  { key: "npwp", label: "NPWP" }, { key: "phone", label: "Nomor telepon", keyboard: "phone-pad" },
  { key: "email", label: "Email perusahaan", keyboard: "email-address" }, { key: "address", label: "Alamat perusahaan", multiline: true },
];
export default function CompanyScreen() {
  const { dark } = useMobileTheme(); const { user } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null); const [form, setForm] = useState<Form>(empty);
  const [loading, setLoading] = useState(false); const [saving, setSaving] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => { setLoading(true); try { const result = await apiFetch<Profile>("/api/v1/company/profile"); setProfile(result); setForm(toForm(result)); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "Profil perusahaan gagal dimuat."); } finally { setLoading(false); } }, []);
  useFocusEffect(useCallback(() => { if (user?.roleCode === "CENTRAL") void refresh(); }, [refresh, user?.roleCode]));
  const save = async () => { setSaving(true); setError(""); setNotice(""); try { const result = await apiFetch<Profile>("/api/v1/company/profile", { method: "PUT", body: JSON.stringify(Object.fromEntries(Object.entries(form).map(([k,v]) => [k, v.trim()]))) }); setProfile(result); setForm(toForm(result)); setNotice("Profil perusahaan tersimpan."); } catch (e) { setError(e instanceof Error ? e.message : "Profil gagal disimpan."); } finally { setSaving(false); } };
  const dirty = !!profile && JSON.stringify(form) !== JSON.stringify(toForm(profile));
  if (user?.roleCode !== "CENTRAL") return <View style={resolveMobileStyle(styles.page)}><Text style={resolveMobileStyle(styles.title)}>Profil Perusahaan</Text><Text style={resolveMobileStyle(styles.note)}>Pengelolaan profil perusahaan hanya tersedia untuk Pusat.</Text></View>;
  return <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}><View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.kicker)}>ADMINISTRASI · PUSAT</Text><Text style={resolveMobileStyle(styles.title)}>Profil Perusahaan</Text><Text style={resolveMobileStyle(styles.heroText)}>Identitas legal, merek dagang dan kontak perusahaan.</Text></View>
    {loading ? <ThemedActivityIndicator color="#08784f"/> : null}{error ? <Text accessibilityRole="alert" style={resolveMobileStyle(styles.error)}>{error} <Text onPress={() => void refresh()}>Coba lagi</Text></Text> : null}
    {profile ? <View style={resolveMobileStyle(styles.card)}>{fields.map((f) => <View key={f.key}><Text style={resolveMobileStyle(styles.label)}>{f.label}</Text><TextInput accessibilityLabel={f.label} value={form[f.key] ?? ""} onChangeText={(value) => setForm((old) => ({ ...old, [f.key]: value }))} keyboardType={f.keyboard} multiline={f.multiline} textAlignVertical={f.multiline ? "top" : "center"} placeholder={`Masukkan ${f.label.toLowerCase()}`} placeholderTextColor={dark ? "#91aa9d" : "#8a9c92"} style={[resolveMobileStyle(styles.input), f.multiline && { minHeight: 82 }]}/></View>)}
      <Text style={resolveMobileStyle(styles.note)}>Perubahan disimpan pada profil kanonis dan dicatat di audit sistem.</Text><Pressable accessibilityRole="button" disabled={!dirty || saving} onPress={() => void save()} style={[resolveMobileStyle(styles.primary), (!dirty || saving) && { opacity: .5 }]}><Ionicons name="save-outline" size={18} color="#fff"/><Text style={resolveMobileStyle(styles.primaryText)}>{saving ? "Menyimpan…" : "Simpan profil"}</Text></Pressable>{notice ? <Text accessibilityLiveRegion="polite" style={resolveMobileStyle(styles.notice)}>{notice}</Text> : null}</View> : null}
  </ScrollView>;
}
const styles = StyleSheet.create({ page:{flexGrow:1,padding:15,paddingBottom:32,gap:12,backgroundColor:"#edf5f0"},hero:{padding:18,borderRadius:18,backgroundColor:"#075b40",borderBottomWidth:3,borderBottomColor:"#d7a92e",gap:5},kicker:{color:"#edc65d",fontSize:10,fontWeight:"900",letterSpacing:1.2},title:{color:"#12352a",fontSize:22,fontWeight:"900"},heroText:{color:"#d4e8dc",fontSize:12,lineHeight:18},card:{backgroundColor:"#fff",borderRadius:17,padding:15,gap:10,borderWidth:1,borderColor:"#c9ddd1",elevation:2},label:{color:"#31584a",fontSize:12,fontWeight:"800",marginTop:4},input:{minHeight:44,borderWidth:1,borderColor:"#d5e4db",borderRadius:11,paddingHorizontal:12,paddingVertical:9,backgroundColor:"#fbfdfb",color:"#173b2c"},note:{color:"#64776d",fontSize:11,lineHeight:16},primary:{minHeight:46,backgroundColor:"#08784f",borderRadius:12,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},primaryText:{color:"#fff",fontWeight:"900"},error:{padding:12,borderRadius:11,backgroundColor:"#fff1f0",color:"#b42318"},notice:{color:"#08784f",fontWeight:"800",fontSize:12}});
