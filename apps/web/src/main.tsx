import "./index.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { AppShell, RequireAdmin, RequireAuth } from "@/components/app-shell";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EditCardPage, NewCardPage } from "@/routes/card-edit";
import { CardViewPage } from "@/routes/card-view";
import { LoginPage } from "@/routes/login";
import { SettingsPage } from "@/routes/settings";
import { WalletPage } from "@/routes/wallet";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 15_000 } },
});

const router = createBrowserRouter([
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
          { element: <RequireAdmin />, children: [{ path: "/admin", lazy: async () => ({ Component: (await import("@/routes/admin")).AdminPage }) }] },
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
