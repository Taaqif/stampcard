import "./index.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Outlet, RouterProvider, ScrollRestoration } from "react-router";
import { AppShell, RequireAdmin, RequireAuth } from "@/components/app-shell";
import { Toaster } from "@/components/ui/sonner";
import { setUnauthorizedHandler } from "@/lib/api";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EditCardPage, NewCardPage } from "@/routes/card-edit";
import { CardViewPage } from "@/routes/card-view";
import { LoginPage } from "@/routes/login";
import { SettingsPage } from "@/routes/settings";
import { WalletPage } from "@/routes/wallet";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 15_000 } },
});

// Session ended server-side: forget cached data; RequireAuth then sends the user to /login.
setUnauthorizedHandler(() => {
  if (queryClient.getQueryData(["me"]) === null) return;
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" && q.queryKey[0] !== "server-info" });
  queryClient.setQueryData(["me"], null);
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

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider router={router} />
        <Toaster position="top-center" richColors />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
