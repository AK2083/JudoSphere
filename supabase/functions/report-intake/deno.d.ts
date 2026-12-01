/** Minimal Deno globals for IDE typecheck without remote deno.land imports. */
declare namespace Deno {
  function serve(
    handler: (request: Request) => Response | Promise<Response>
  ): void
}
