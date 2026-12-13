/**
 * Ambient typings for the Deno JSR import used by Edge Functions.
 * tsserver does not resolve `jsr:` specifiers; Deno runtime still loads JSR.
 */
declare module 'jsr:@supabase/supabase-js@2' {
  export type PostgrestError = {
    message: string
    code?: string
  }

  export type QueryResult<T> = {
    data: T | null
    error: PostgrestError | null
  }

  export type FilterBuilder<T> = PromiseLike<QueryResult<T>> & {
    select(columns: string): FilterBuilder<T>
    eq(column: string, value: string): FilterBuilder<T>
    maybeSingle(): Promise<QueryResult<T>>
    insert(row: T): Promise<QueryResult<null>>
    upsert(row: T | Partial<T>): Promise<QueryResult<null>>
    update(row: Partial<T>): FilterBuilder<T>
  }

  export type SupabaseClient = {
    from<T extends object = Record<string, string | number | boolean | null>>(
      table: string
    ): FilterBuilder<T>
  }

  export function createClient(
    url: string,
    key: string,
    options?: {
      auth?: {
        persistSession?: boolean
        autoRefreshToken?: boolean
      }
    }
  ): SupabaseClient
}
