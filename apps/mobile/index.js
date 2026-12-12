// Define headless tasks before Expo Router loads route modules. On Android,
// WorkManager may start the JS runtime without mounting the navigation tree.
import "./src/offline/backgroundSyncTask";
import "expo-router/entry";
