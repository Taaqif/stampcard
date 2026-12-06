import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { CardForm } from "@/components/card-form";
import { createCard, setLogo } from "@/lib/cards";

export default function NewCard() {
  const { scan } = useLocalSearchParams<{ scan?: string }>();
  return (
    <CardForm
      title="New card"
      startWithScan={scan === "1"}
      onSave={({ logo, ...input }) => {
        const id = createCard(input);
        if (logo) setLogo(id, logo);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace(`/card/${id}`);
      }}
    />
  );
}
