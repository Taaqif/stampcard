import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { Alert } from "react-native";
import { CardForm } from "@/components/card-form";
import { deleteCard, setArchived, setLogo, updateCard, useCard } from "@/lib/cards";
import { can } from "@/lib/settings";

export default function EditCard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const card = useCard(id);
  if (!card) return null;
  const archive = () => {
    setArchived(card.id, true);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.dismissTo("/");
  };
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
      onArchive={can("archive") && !card.archived ? archive : undefined}
      // Only the owner deletes (a contributor can edit the card, not remove it for everyone).
      onDelete={!card.isOwner ? undefined : () =>
        Alert.alert(`Delete ${card.name}?`, "This removes the card from this phone" + (card.ownerId !== "local" ? " and your server." : ".") + (can("archive") && !card.archived ? " Archive it instead to keep it out of the way." : ""), [
          { text: "Cancel", style: "cancel" },
          ...(can("archive") && !card.archived ? [{ text: "Archive", onPress: archive }] : []),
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
