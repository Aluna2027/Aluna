import Link from 'next/link';
import { deletePost } from '@/app/(app)/feed/actions';
import { reportPath } from '@/lib/community-safety';

export function PostActionsMenu({ id, returnTo, className }: { id: string; returnTo?: string | null; className: string }) {
  return <details className={className}>
    <summary aria-label="Post actions" className="grid h-8 w-8 cursor-pointer list-none place-items-center rounded-full text-xl leading-none text-muted hover:bg-panel-raised hover:text-ink">⋯</summary>
    <div className="absolute right-0 mt-2 min-w-36 rounded-xl border border-line bg-panel p-2 shadow-xl">
      {returnTo ? <>
        <Link href={`/posts/${id}/edit`} className="block rounded-lg px-3 py-2 text-sm text-gold hover:bg-panel-raised">Edit post</Link>
        <form action={deletePost}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="return_to" value={returnTo} />
          <button className="w-full rounded-lg px-3 py-2 text-left text-sm text-red-300 hover:bg-panel-raised">Delete post</button>
        </form>
      </> : <Link href={reportPath('post', id)} className="block rounded-lg px-3 py-2 text-sm hover:bg-panel-raised">Report post</Link>}
    </div>
  </details>;
}
