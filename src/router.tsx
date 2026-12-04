import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { RoutePendingSkeleton } from "@/components/ui/skeleton-loader";

export const getRouter = () => {
  // Un QueryClient por router: en SSR se crea por request (sin fugas entre usuarios).
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    // Sin esto el router espera 1 s antes de mostrar algo: tras el clic la página anterior se
    // queda inmóvil. 200 ms para que un preload exitoso no parpadee; 300 ms mínimo una vez visible.
    defaultPendingComponent: RoutePendingSkeleton,
    defaultPendingMs: 200,
    defaultPendingMinMs: 300,
    // Expone queryClient en el contexto de cada ruta: los loaders pueden
    // hacer context.queryClient.ensureQueryData(...) para precargar datos
    // en el hover/intent del preload, no solo al montar el componente.
    context: { queryClient },
    Wrap: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });

  return router;
};
