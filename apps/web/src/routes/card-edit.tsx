import { ArrowLeft, Trash2 } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { FullPageSpinner } from "@/components/app-shell";
import { CardForm, type CardFormValues } from "@/components/card-form";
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
import { useMe } from "@/hooks/use-auth";
import { useCard, useCreateCard, useDeleteCard, useUpdateCard } from "@/hooks/use-cards";
import { api, errorMessage } from "@/lib/api";
import { useState } from "react";

function Header({ title, back }: { title: string; back: string }) {
  return (
    <div className="flex items-center gap-3 pt-6 pb-6">
      <Button asChild variant="ghost" size="icon" className="rounded-full" aria-label="Back">
        <Link to={back}>
          <ArrowLeft />
        </Link>
      </Button>
      <h1 className="text-3xl font-black tracking-tighter">{title}</h1>
    </div>
  );
}

async function saveLogo(id: string, logo: CardFormValues["logo"]) {
  if (!logo.changed) return;
  if (logo.file) await api(`/cards/${id}/logo`, { method: "PUT", body: logo.file, headers: { "content-type": logo.file.type } });
  else await api(`/cards/${id}/logo`, { method: "DELETE" });
}

export function NewCardPage() {
  const me = useMe().data!;
  const create = useCreateCard();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);

  return (
    <div className="mx-auto max-w-xl px-4">
      <Header title="Add card" back="/" />
      <CardForm
        canShare={!!me.householdId}
        submitLabel="Add to wallet"
        submitting={busy}
        startWithScanner={params.get("scan") === "1"}
        onSubmit={async ({ logo, ...values }) => {
          setBusy(true);
          try {
            const card = await create.mutateAsync(values);
            await saveLogo(card.id, logo).catch((e) => toast.error(`Card saved, but logo failed: ${errorMessage(e)}`));
            toast.success(`${card.name} added`);
            navigate(`/cards/${card.id}`, { replace: true });
          } catch (e) {
            toast.error(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}

export function EditCardPage() {
  const { id } = useParams();
  const me = useMe().data!;
  const { data: card, isPending } = useCard(id);
  const update = useUpdateCard(id!);
  const del = useDeleteCard();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  if (isPending) return <FullPageSpinner />;
  if (!card) return <p className="p-8 text-center font-bold">Card not found.</p>;

  return (
    <div className="mx-auto max-w-xl px-4">
      <Header title="Edit card" back={`/cards/${card.id}`} />
      <CardForm
        initial={card}
        canShare={!!me.householdId}
        submitLabel="Save changes"
        submitting={busy}
        onSubmit={async ({ logo, favorite: _f, ...values }) => {
          setBusy(true);
          try {
            await update.mutateAsync(values);
            await saveLogo(card.id, logo);
            toast.success("Saved");
            navigate(`/cards/${card.id}`, { replace: true });
          } catch (e) {
            toast.error(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" className="mt-4 h-12 w-full rounded-2xl font-bold text-destructive hover:bg-destructive/10 hover:text-destructive">
            <Trash2 /> Delete card
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {card.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be removed from all your devices{card.sharedWithHousehold ? " and your household" : ""}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                await del.mutateAsync(card.id);
                toast.success(`${card.name} deleted`);
                navigate("/", { replace: true });
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
