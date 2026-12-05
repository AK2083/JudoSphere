/**
 * Minimal Deno globals for IDE / tsserver when the Deno language service is inactive.
 * Keep this file ambient (no top-level import/export) so `Deno` stays global.
 * Do not also `declare const Deno` — that duplicates the namespace identifier.
 */
declare namespace Deno {
  function serve(handler: (request: Request) => Response | Promise<Response>): void
  namespace env {
    function get(key: string): string | undefined
  }
}
