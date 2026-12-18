export interface MediaClaim {
  bucket: string;
  object_path: string;
  lease: string;
}
export function isRetentionWorkerAuthorized(authorization: string, secret: string): boolean;
export function retentionModeDecision(mode: unknown, enabled: boolean): 'dry-run' | 'execute' | 'inactive' | 'invalid';
export function processMediaClaims(
  claims: MediaClaim[],
  handlers: {
    remove(bucket: string, paths: string[]): Promise<boolean>;
    finish(lease: string, storageFailed: boolean): Promise<{ data?: string; error?: unknown }>;
  },
): Promise<{ removed: number; failed: number }>;
