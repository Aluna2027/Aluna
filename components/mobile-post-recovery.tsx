'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { clearMobilePost, mobilePostToReview, subscribeToMobilePosts } from '@/lib/pending-mobile-post';
import { createClient } from '@/lib/supabase/client';

export function MobilePostRecovery({ userId }: { userId: string }) {
  const pending = useSyncExternalStore(subscribeToMobilePosts, () => mobilePostToReview(userId), () => null);
  const [published, setPublished] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string; message: string; canClear?: boolean } | null>(null);
  const [checking, setChecking] = useState(false);

  async function check(id: string) {
    setChecking(true);
    setResult(null);
    try {
      if (!navigator.onLine) {
        setResult({ id, message: 'Reconnect to check whether the post was published.' });
        return;
      }
      const client = createClient();
      const { data: { user }, error: authError } = await client.auth.getUser();
      if (authError || user?.id !== userId) {
        setResult({ id, message: 'Sign in to the same account before checking this post.' });
        return;
      }
      const { data, error } = await client.from('posts').select('id').eq('id', id)
        .like('media_path', userId + '/' + id + '/%').maybeSingle();
      if (error) throw error;
      if (data?.id === id) {
        setPublished(id);
        clearMobilePost(userId, id);
      } else {
        setResult({ id, canClear: true, message: 'Publication could not be confirmed. Check your feed before starting another post.' });
      }
    } catch {
      setResult({ id, message: 'The connection did not confirm the post status. Try checking again.' });
    } finally {
      setChecking(false);
    }
  }

  if (pending) return <section className="mb-4 space-y-2 rounded-xl border border-line bg-panel p-4 text-sm">
    <p role="status">{result?.id === pending ? result.message : 'Your last attachment post needs a publication check.'}</p>
    <div className="flex flex-wrap gap-4">
      <button type="button" className="text-gold" disabled={checking} onClick={() => void check(pending)}>
        {checking ? 'Checking publication…' : 'Check publication'}
      </button>
      {result?.id === pending && result.canClear && !checking && <button type="button" className="text-muted" onClick={() => {
        if (window.confirm('Clear this check? If you submit again, the original post may already be published.')) {
          clearMobilePost(userId, pending);
        }
      }}>Clear check</button>}
    </div>
  </section>;
  if (published) return <p role="status" className="mb-4 rounded-xl border border-line bg-panel p-4 text-sm">
    Your attachment post was published. <Link className="text-gold" href={'/posts/' + published}>View post</Link>
    <button type="button" onClick={() => setPublished(null)} className="ml-4 text-muted">Dismiss</button>
  </p>;
  return null;
}
