import { fetchJson } from "#shared/http/fetchJson.ts";
import { FLOCI_ENDPOINTS, flociUrl } from "./endpoints.ts";

// No zod: web calls this facade from Layout (main bundle), and zod would add ~90 KB
interface FlociManifest {
  version?: string;
  edition?: string;
}

interface FlociHealth {
  services: Record<string, string>;
}

type FlociInfo = FlociManifest & FlociHealth;

export function createFlociService(baseUrl: string) {
  return {
    getInfo: async (init?: { signal?: AbortSignal }): Promise<FlociInfo> => {
      const [manifest, health] = await Promise.all([
        fetchJson<FlociManifest>(flociUrl(baseUrl, FLOCI_ENDPOINTS.info), init),
        fetchJson<FlociHealth>(flociUrl(baseUrl, FLOCI_ENDPOINTS.health), init),
      ]);

      return { ...manifest, services: health.services };
    },
    // Resets every service's data; Floci returns 409 if some service can't reset
    resetData: () => fetchJson(flociUrl(baseUrl, FLOCI_ENDPOINTS.reset), { method: "POST" }),
  };
}
