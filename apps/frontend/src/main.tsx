import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "@/app/App";
import { ErrorBoundary } from "@/components/layout/ErrorBoundary";
import { Toaster } from "@/components/ui/Toaster";
import "@/index.css";
import { installErrorReporter, reportError } from "@/lib/errorReporter";

installErrorReporter();

const queryClient = new QueryClient({
  // React Query tự giữ lỗi lại, không văng ra ngoài -> phải bắt ở đây mới ghi được nhật ký
  queryCache: new QueryCache({ onError: (error) => reportError(error) }),
  mutationCache: new MutationCache({ onError: (error) => reportError(error) }),
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
        {/* Thông báo nổi toàn app: gọi toast.success / error / warning trong @/lib/toast */}
        <Toaster />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
