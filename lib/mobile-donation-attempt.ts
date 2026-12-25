const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type AttemptStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readDonationAttempt(storage: AttemptStorage, scope: string) {
  const id = storage.getItem('aluna.pending-donation.' + scope);
  return id && uuid.test(id) ? id : null;
}

export function keepDonationAttempt(storage: AttemptStorage, scope: string, proposedId: string) {
  const existing = readDonationAttempt(storage, scope);
  if (existing) return existing;
  if (!uuid.test(proposedId)) throw new Error('Invalid donation attempt');
  storage.setItem('aluna.pending-donation.' + scope, proposedId);
  return proposedId;
}

export function clearDonationAttempt(storage: AttemptStorage, scope: string, id: string) {
  if (readDonationAttempt(storage, scope) === id) storage.removeItem('aluna.pending-donation.' + scope);
}
