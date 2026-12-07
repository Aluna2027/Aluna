import { a3FeedManifestMarker } from '@/lib/a3-manifest-diagnostic';

export default function FeedLayout({ children }: { children: React.ReactNode }) {
  const marker = a3FeedManifestMarker();
  return <>{marker && <span hidden data-a3-flight={JSON.stringify(marker)} />}{children}</>;
}
