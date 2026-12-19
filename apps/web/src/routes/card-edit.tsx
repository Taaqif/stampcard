import { ArrowLeft, Check, Trash2 } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { FullPageSpinner, Page, PageHeader } from "@/components/app-shell";
import { CARD_FORM_ID, CardForm } from "@/components/card-form";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useCard, useCreateCard, useDeleteCard, useSaveLogo, useUpdateCard } from "@/hooks/use-cards";
import { errorMessage } from "@/lib/api";
import { useState } from "react";

export function NewCardPage() {
  const location = useLocation();
  const create = useCreateCard();
  const saveLogo = useSaveLogo();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);

  return (
    <Page>
      <PageHeader
        title="Add card"
        back={() => (location.key !== "default" ? navigate(-1) : navigate("/", { replace: true }))}
        sticky
      >
        <SaveButton busy={busy} label="Add" />
      </PageHeader>
      <CardForm
        submitLabel="Add card"
        submitting={busy}
        startWithScanner={params.get("scan") === "1"}
        onSubmit={async ({ logo, ...values }) => {
          setBusy(true);
          try {
            const card = await create.mutateAsync(values);
            await saveLogo(card.id, logo).catch((e) => toast.error(`Card saved, but logo failed: ${errorMessage(e)}`));
            toast.success(`${card.name} added`);
            // Replaces /cards/new, so the entry below is the wallet: back pops straight to it.
            navigate(`/cards/${card.id}`, { replace: true, state: { fromWallet: true } });
          } catch (e) {
            toast.error(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
    </Page>
  );
}

export function EditCardPage() {
  const { id } = useParams();
  const { data: card, isPending } = useCard(id);
  const update = useUpdateCard(id!);
  const saveLogo = useSaveLogo();
  const del = useDeleteCard();
  const navigate = useNavigate();
  const location = useLocation();
  const editState = location.state as { fromCard?: boolean; cardFromWallet?: boolean } | null;
  const [busy, setBusy] = useState(false);

  if (isPending) return <FullPageSpinner />;
  if (!card) return <p className="p-8 text-center font-bold">Card not found.</p>;
  // Viewers can't edit; send them to the card itself.
  if (!card.isOwner && card.access !== "contributor") return <Navigate to={`/cards/${card.id}`} replace />;

  return (
    <Page>
      <PageHeader
        title="Edit card"
        // Back goes to the wallet. If we came wallet → card → edit, pop both instead of pushing (no loops).
        back={() => (editState?.cardFromWallet ? navigate(-2) : navigate("/", { replace: true }))}
        sticky
      >
        <SaveButton busy={busy} label="Save" />
      </PageHeader>
      <CardForm
        initial={card}
        submitLabel="Save changes"
        submitting={busy}
        // Favourite and archived are the card screen's own actions: saving the form never changes them.
        onSubmit={async ({ logo, favorite: _f, ...values }) => {
          setBusy(true);
          try {
            await update.mutateAsync(values);
            await saveLogo(card.id, logo);
            toast.success("Saved");
            // Opened from the card screen: pop back to it instead of stacking another copy (avoids back-button loops).
            if (editState?.fromCard) navigate(-1);
            else navigate(`/cards/${card.id}`, { replace: true });
          } catch (e) {
            toast.error(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
      {card.isOwner && (
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            variant="ghost"
            className="mt-4 h-12 w-full rounded-2xl lg:ml-auto lg:flex lg:w-[calc(50%-1.25rem)] font-bold text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 /> Delete card
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {card.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be removed from all your devices, and for anyone it’s shared with.
              {!card.archived && " Archive it instead to keep it out of the way."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 rounded-xl font-bold">Cancel</AlertDialogCancel>
            {!card.archived && (
              <AlertDialogAction
                className="h-11 rounded-xl border bg-background font-bold text-foreground hover:bg-muted"
                onClick={async () => {
                  try {
                    await update.mutateAsync({ archived: true });
                    toast.success(`${card.name} archived`);
                    navigate("/", { replace: true });
                  } catch (e) {
                    toast.error(errorMessage(e));
                  }
                }}
              >
                Archive
              </AlertDialogAction>
            )}
            <AlertDialogAction
              className="h-11 rounded-xl bg-red-600 font-bold text-white hover:bg-red-700"
              onClick={async () => {
                try {
                  await del.mutateAsync(card.id);
                  toast.success(`${card.name} deleted`);
                  navigate("/", { replace: true });
                } catch (e) {
                  toast.error(errorMessage(e));
                }
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      )}
    </Page>
  );
}

/** Save, pinned in the header (like the app's tick): submits the card form from outside it. */
function SaveButton({ busy, label }: { busy: boolean; label: string }) {
  return (
    <Button type="submit" form={CARD_FORM_ID} disabled={busy} className="h-11 rounded-full px-5 font-bold">
      <Check strokeWidth={3} /> {busy ? "Saving…" : label}
    </Button>
  );
}
