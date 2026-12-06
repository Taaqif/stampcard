import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/buttons";
import { StampMark } from "@/components/stamp-mark";
import { T } from "@/components/text";
import { errorMessage } from "@/lib/api";
import { pairWithCode } from "@/lib/sync";
import { useTheme } from "@/lib/theme";

/** Deep link from the web's pairing QR (stampcard://pair?server=…&code=…), opened by the phone's camera app. */
export default function Pair() {
  const { server, code } = useLocalSearchParams<{ server?: string; code?: string }>();
  const t = useTheme();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!server || !code) return setError("This pairing link is incomplete.");
    pairWithCode(server, code)
      .then(() => router.replace("/"))
      .catch((e) => setError(errorMessage(e)));
  }, [server, code]);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 20, padding: 32, backgroundColor: t.bg }}>
      <StampMark size={72} color={t.text} />
      {error ? (
        <>
          <T weight="black" size={24} tight style={{ textAlign: "center" }}>
            Couldn't connect
          </T>
          <T color={t.muted} style={{ textAlign: "center" }}>
            {error}
          </T>
          <Button title="Back to cards" onPress={() => router.replace("/")} />
        </>
      ) : (
        <>
          <ActivityIndicator color={t.muted} />
          <T weight="semibold" color={t.muted}>
            Connecting to {server}…
          </T>
        </>
      )}
    </View>
  );
}
