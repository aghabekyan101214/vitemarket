import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { ApiError } from "@/api/errors";
import { AuthProvider } from "@/auth/AuthProvider";
import { FeedbackProvider } from "@/components/feedback";
import { AppLayout } from "@/layout/AppLayout";
import { ActivityPage } from "@/pages/ActivityPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { ProductCreatePage } from "@/pages/products/ProductCreatePage";
import { ProductEditPage } from "@/pages/products/ProductEditPage";
import { ProductsPage } from "@/pages/products/ProductsPage";
import { UsersPage } from "@/pages/users/UsersPage";
import { WebsiteCreatePage } from "@/pages/websites/WebsiteCreatePage";
import { WebsiteDomainsTab } from "@/pages/websites/WebsiteDomainsTab";
import { WebsiteLayout } from "@/pages/websites/WebsiteLayout";
import { WebsitePagesTab } from "@/pages/websites/WebsitePagesTab";
import { WebsiteProductsTab } from "@/pages/websites/WebsiteProductsTab";
import { WebsiteSettingsTab } from "@/pages/websites/WebsiteSettingsTab";
import { WebsiteThemeTab } from "@/pages/websites/WebsiteThemeTab";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      // 4xx won't fix themselves; retry only network/server errors, once.
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 1,
    },
  },
  mutationCache: new MutationCache(),
});

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "websites/new", element: <WebsiteCreatePage /> },
      {
        path: "websites/:websiteId",
        element: <WebsiteLayout />,
        children: [
          { index: true, element: <WebsiteProductsTab /> },
          { path: "domains", element: <WebsiteDomainsTab /> },
          { path: "pages", element: <WebsitePagesTab /> },
          { path: "theme", element: <WebsiteThemeTab /> },
          { path: "settings", element: <WebsiteSettingsTab /> },
        ],
      },
      { path: "products", element: <ProductsPage /> },
      { path: "products/new", element: <ProductCreatePage /> },
      { path: "products/:productId", element: <ProductEditPage /> },
      { path: "users", element: <UsersPage /> },
      { path: "activity", element: <ActivityPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <FeedbackProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </FeedbackProvider>
    </QueryClientProvider>
  </StrictMode>,
);
