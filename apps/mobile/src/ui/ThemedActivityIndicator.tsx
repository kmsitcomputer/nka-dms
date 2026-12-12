import { useMobileTheme } from "../theme/ThemeContext";
import { ActivityIndicator, type ActivityIndicatorProps } from "react-native";

function darkIndicatorColor(color: ActivityIndicatorProps["color"]): ActivityIndicatorProps["color"] {
  if (typeof color !== "string") return "#6ee7b7";
  const normalized = color.toLowerCase();
  if (["#08784f", "#047857", "#07834d", "#008060"].includes(normalized)) return "#6ee7b7";
  if (["#b45309", "#a56a05", "#d97706"].includes(normalized)) return "#fcd34d";
  if (["#b91c1c", "#b42318", "#a5271d"].includes(normalized)) return "#fca5a5";
  return color;
}

export function ThemedActivityIndicator(props: ActivityIndicatorProps) {
  const { dark } = useMobileTheme();
  return <ActivityIndicator {...props} color={dark ? darkIndicatorColor(props.color) : props.color} />;
}
