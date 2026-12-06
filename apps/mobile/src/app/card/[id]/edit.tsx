import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { Alert } from "react-native";
import { CardForm } from "@/components/card-form";
import { deleteCard, setLogo, updateCard, useCard } from "@/lib/cards";

export default function EditCard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const card = useCard(id);
  if (!card) return null;
  return (
    <CardForm
      title="Edit card"
      initial={{ ...card, logo: card.logoUri ? { uri: card.logoUri } : null }}
      onSave={({ logo, ...patch }) => {
        updateCard(card.id, patch);
        if ((logo?.uri ?? null) !== card.logoUri) setLogo(card.id, logo);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.back();
      }}
      onDelete={() =>
        Alert.alert(`Delete ${card.name}?`, "This removes the card from this phone" + (card.ownerId !== "local" ? " and your server." : "."), [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: () => {
              deleteCard(card.id);
              router.dismissTo("/");
            },
          },
        ])
      }
    />
  );
}
