'use client';

import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { SidebarNav } from '@/components/sidebar-nav';
import { signOut } from '@/app/(auth)/login/actions';

export function MobileSidebarMenu({ isAlunaSuperAdmin = false }: { isAlunaSuperAdmin?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const menu = dialog.current;
    const opener = trigger.current;
    if (!open || !menu) return;
    const previousOverflow = document.body.style.overflow;
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeOnDesktop = () => { if (desktop.matches) setOpen(false); };
    const escapeFallback = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    const modalSupported = typeof menu.showModal === 'function';
    if (modalSupported) menu.showModal();
    else {
      menu.setAttribute('open', '');
      document.addEventListener('keydown', escapeFallback);
    }
    close.current?.focus();
    document.body.style.overflow = 'hidden';
    desktop.addEventListener('change', closeOnDesktop);
    closeOnDesktop();
    return () => {
      desktop.removeEventListener('change', closeOnDesktop);
      document.removeEventListener('keydown', escapeFallback);
      document.body.style.overflow = previousOverflow;
      if (modalSupported) menu.close();
      else menu.removeAttribute('open');
      if (!desktop.matches) opener?.focus();
    };
  }, [open]);

  return <>
    <button ref={trigger} type="button" aria-label="Open navigation" aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(true)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl hover:bg-panel-raised lg:hidden">
      <Menu size={24}/>
    </button>
    <dialog ref={dialog} data-mobile-navigation aria-label="Main navigation" aria-modal="true"
      onCancel={event => { event.preventDefault(); setOpen(false); }}
      className="fixed inset-0 z-50 m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 text-ink backdrop:bg-black/55">
      <div aria-hidden="true" onClick={() => setOpen(false)} className="absolute inset-0"/>
      <div className="glass relative h-full w-4/5 overflow-y-auto overscroll-contain rounded-r-2xl pl-[max(.75rem,env(safe-area-inset-left))] pr-3 pt-[max(.75rem,env(safe-area-inset-top))] pb-[max(.75rem,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center justify-between gap-2 px-3 py-3 text-sm font-semibold">
          Navigation
          <button ref={close} type="button" aria-label="Close navigation" onClick={() => setOpen(false)}
            className="grid h-9 w-9 place-items-center rounded-lg hover:bg-panel-raised"><X size={20}/></button>
        </div>
        <SidebarNav isAlunaSuperAdmin={isAlunaSuperAdmin} onNavigate={() => setOpen(false)}/>
        <form action={signOut} className="mt-3 border-t border-line px-3 pt-4"><button className="text-sm text-muted hover:text-ink">Sign out</button></form>
      </div>
    </dialog>
  </>;
}
