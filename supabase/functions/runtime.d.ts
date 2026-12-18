declare module 'npm:@supabase/supabase-js@2' {
  interface RpcResult<T = unknown> {
    data: T | null;
    error: { code?: string; message?: string } | null;
    count?: number | null;
    single<TValue = unknown>(): Promise<RpcResult<TValue>>;
  }
  interface Query extends PromiseLike<RpcResult> {
    single<TValue = unknown>(): Promise<RpcResult<TValue>>;
    select(columns?: string, options?: Record<string, unknown>): Query;
    lt(column: string, value: string | number): Query;
    or(filters: string): Query;
    is(column: string, value: null): Query;
    lte(column: string, value: string): Query;
  }
  interface Client {
    rpc(name: string, args?: Record<string, unknown>): Query;
    from(table: string): Query;
    storage: { from(bucket: string): { remove(paths: string[]): Promise<{ error?: unknown | null }> } };
  }
  export function createClient(...args: unknown[]): Client;
}

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};
