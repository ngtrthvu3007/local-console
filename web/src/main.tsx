import "@cloudscape-design/global-styles/index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";
import { I18nProvider } from "@cloudscape-design/components/i18n";
import messages from "@cloudscape-design/components/i18n/messages/all.en";
import { applyColorPreference, readColorPreference } from "@shared/colorMode.ts";
import { QUERY_RETRY_COUNT } from "@shared/constants.ts";
import { applyTimeZone } from "@shared/settings.ts";
import { router } from "./router.tsx";

const LOCALE = "en";
const ROOT_ELEMENT_ID = "root";

applyColorPreference(readColorPreference());
applyTimeZone();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: QUERY_RETRY_COUNT, refetchOnWindowFocus: false },
  },
});

createRoot(document.getElementById(ROOT_ELEMENT_ID)!).render(
  <StrictMode>
    <I18nProvider locale={LOCALE} messages={[messages]}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nProvider>
  </StrictMode>,
);
