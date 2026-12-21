import "./index.css";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Outlet, RouterProvider, ScrollRestoration } from "react-router";
import { AppShell, RequireAdmin, RequireAuth } from "@/components/app-shell";
import { Toaster } from "@/components/ui/sonner";
import { isOfflineError, setUnauthorizedHandler } from "@/lib/api";
import { CACHE_BUSTER, clearOfflineData, OFFLINE_MAX_AGE, persister, shouldPersistQuery } from "@/lib/offline";
import { OfflineIndicator } from "@/components/offline-indicator";
import { registerServiceWorker } from "@/lib/service-worker";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EditCardPage, NewCardPage } from "@/routes/card-edit";
import { CardViewPage } from "@/routes/card-view";
import { LoginPage } from "@/routes/login";
import { SettingsPage } from "@/routes/settings";
import { ArchivedPage, WalletPage } from "@/routes/wallet";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Offline: one quick failure is enough; cached data keeps showing.
      retry: (count, e) => !isOfflineError(e) && count < 1,
      refetchOnWindowFocus: true,
      staleTime: 15_000,
      // Never garbage-collect: anything dropped from memory also drops out of the offline copy. (Not
      // OFFLINE_MAX_AGE: 30 days overflows setTimeout's ~24.8-day limit and fires immediately.) Old data still
      // expires via the persister's maxAge.
      gcTime: Infinity,
    },
    // Run writes even when offline: api() then fails fast with a clear message instead of the mutation
    // silently pausing (and a save button spinning) until the connection returns.
    mutations: { networkMode: "always" },
  },
});

// Session ended server-side: forget cached data; RequireAuth then sends the user to /login.
setUnauthorizedHandler(() => {
  if (queryClient.getQueryData(["me"]) === null) return;
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" && q.queryKey[0] !== "server-info" });
  queryClient.setQueryData(["me"], null);
  void clearOfflineData();
});

// New pages open at the top (an opened card is fully in view); back/forward restores where you were.
function Root() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  );
}

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: "/login", element: <LoginPage /> },
      // Public, timed card links: no account needed.
      // Invitation links: work signed out too (sign in, or open the phone app).
      { path: "/invite/:token", lazy: async () => ({ Component: (await import("@/routes/invite")).InvitePage }) },
      { path: "/s/:token", lazy: async () => ({ Component: (await import("@/routes/public-card")).PublicCardPage }) },
      // Dev-only: the mobile app's home-screen widgets, rendered for styling (not in production builds).
      ...(import.meta.env.DEV
        ? [{ path: "/widget-lab", lazy: async () => ({ Component: (await import("@/routes/widget-lab")).WidgetLabPage }) }]
        : []),
      {
        element: <RequireAuth />,
        children: [
          { path: "/cards/:id", element: <CardViewPage /> },
          {
            element: <AppShell />,
            children: [
              { index: true, element: <WalletPage /> },
              { path: "/cards/new", element: <NewCardPage /> },
              { path: "/cards/:id/edit", element: <EditCardPage /> },
              { path: "/settings", element: <SettingsPage /> },
              { path: "/archived", element: <ArchivedPage /> },
              { path: "/households", lazy: async () => ({ Component: (await import("@/routes/households")).HouseholdsPage }) },
              {
                element: <RequireAdmin />,
                children: [
                  { path: "/admin", lazy: async () => ({ Component: (await import("@/routes/admin")).AdminPage }) },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
]);

registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: OFFLINE_MAX_AGE,
        buster: CACHE_BUSTER,
        dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
      }}
      // The saved copy of "who am I" counts as fresh for a while, so a page load right after signing in elsewhere
      // (SSO's redirect back to /) kept showing the saved "signed out" and the login page. Ask again on every load;
      // offline, the check fails and the saved copy stays.
      onSuccess={() => void queryClient.invalidateQueries({ queryKey: ["me"] })}
    >
      <TooltipProvider>
        <RouterProvider router={router} />
        <OfflineIndicator />
        <Toaster position="top-center" richColors />
      </TooltipProvider>
    </PersistQueryClientProvider>
  </StrictMode>,
);
