import { Redirect } from "expo-router";
import { useSession } from "../src/session/SessionContext";
import { AppLoading } from "../src/ui/AppLoading";

export default function Home() {
  const { user, loading, mustChangePassword } = useSession();
  if (loading) return <AppLoading label="Memeriksa sesi…" />;
  if (mustChangePassword) return <Redirect href="/change-password" />;
  if (user) return <Redirect href="/(tabs)/home" />;
  return <Redirect href="/login" />;
}
