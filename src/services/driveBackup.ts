import Constants from "expo-constants";
import { useCallback, useMemo, useState } from "react";
import { Alert } from "react-native";

import type { BackupBundle } from "../types/models";

export function useDriveBackup() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Drive backup is disabled until Google OAuth IDs are configured.");
  const oauthConfig = useMemo(() => getOAuthConfig(), []);
  const hasClientIds = Boolean(oauthConfig.androidClientId && oauthConfig.webClientId);

  const backup = useCallback(
    async (bundle: BackupBundle) => {
      if (!hasClientIds) {
        setStatus("Drive backup unavailable: set androidClientId + webClientId in app.json.");
        Alert.alert(
          "Drive setup needed",
          "Set expo.extra.googleOAuth.androidClientId and webClientId in app.json. In Expo Go, Google auth may still be limited; a development build is recommended."
        );
        return;
      }
      setBusy(true);
      try {
        void bundle;
        setStatus("Drive backup is not enabled in this build yet.");
        Alert.alert("Not enabled yet", "Google Drive backup is wired for a development build setup. Core app features still work locally.");
      } catch (error) {
        setStatus(String(error));
        Alert.alert("Backup failed", String(error));
      } finally {
        setBusy(false);
      }
    },
    [hasClientIds]
  );

  const restore = useCallback(async () => {
    if (!hasClientIds) {
      setStatus("Drive restore unavailable: set androidClientId + webClientId in app.json.");
      Alert.alert(
        "Drive setup needed",
        "Set expo.extra.googleOAuth.androidClientId and webClientId in app.json. In Expo Go, Google auth may still be limited; a development build is recommended."
      );
      return null;
    }
    setBusy(true);
    try {
      setStatus("Drive restore is not enabled in this build yet.");
      Alert.alert("Not enabled yet", "Google Drive restore is wired for a development build setup. Core app features still work locally.");
      const bundle = null;
      return bundle;
    } catch (error) {
      setStatus(String(error));
      Alert.alert("Restore failed", String(error));
      return null;
    } finally {
      setBusy(false);
    }
  }, [hasClientIds]);

  return { backup, restore, busy, status };
}

function getOAuthConfig() {
  const extra = Constants.expoConfig?.extra as { googleOAuth?: { androidClientId?: string; webClientId?: string } } | undefined;
  return {
    androidClientId: extra?.googleOAuth?.androidClientId ?? "",
    webClientId: extra?.googleOAuth?.webClientId ?? ""
  };
}
