---
description: Domain types live in dedicated modules — never nested in functions or mixed into validate/logic files
alwaysApply: true
---

# TypeScript types — domain separation

Keep **types and type-level constants** out of behavior modules. Prefer dedicated type modules; keep validate/handlers/composables as logic-only.

## Do

- Split by domain concern into separate files (e.g. JSON boundary vs wire contract vs validate outcomes).
- Declare module-level types **above** functions — never inside a function body.
- Re-export public types from the package/slice barrel (`index.ts`).
- Mirror the same split for Deno Edge twins (`types.ts` + `validate.ts`), not one mixed file.
- Prefer concrete domain types (`JsonValue`, payload shapes) over `unknown` / grab-bag records at boundaries.

## Do not

- Colocate large exported type graphs in the same file as parsing, I/O, or UI logic.
- Define `type` / `interface` inside functions or callbacks.
- Grow a “types + everything” God file when two concerns already have different change reasons.

## Reference layout

`src/shared/lib/reportIntakeValidate/`:

- `jsonValue.ts` — JSON boundary types
- `reportWireTypes.ts` — wire contract + outcomes
- `reportIntakePersistTypes.ts` — persist/fold outcomes
- `validateReportWire.ts` / `persistReportIntake.ts` — logic only

Deno twin: `types.ts` + `validate.ts` + `fold.ts` + `persist.ts`.

```typescript
// ❌ BAD — domain types buried in the behavior file / inside functions
export function validate(body: unknown) {
  type Payload = { id: string }
  // ...
}

// ✅ GOOD — types in a domain module; function file imports them
import type { ReportWirePayload } from './reportWireTypes'
import type { JsonValue } from './jsonValue'

export function validateReportWireBody(body: JsonValue): ReportWireValidationResult {
  // logic only
}
```
