/**
 * JSON value tree for the report-intake validate boundary.
 * Callers cast `request.json()` / `JSON.parse` results to {@link JsonValue}.
 */

/** JSON primitive values from a parsed request body. */
export type JsonPrimitive = string | number | boolean | null

/** JSON object from a parsed request body. */
export type JsonObject = { readonly [key: string]: JsonValue }

/** Typed JSON value tree (arrays, objects, primitives). */
export type JsonValue = JsonPrimitive | JsonValue[] | JsonObject
