type Result = { error: null | { code?: string; status?: number; statusCode?: string } };

/** A retry keeps the original object path, file and post ID. */
export function postAttachmentAttempt(
  upload: () => PromiseLike<Result>,
  insert: () => PromiseLike<Result>,
  alreadyPublished: () => PromiseLike<boolean>,
) {
  let uploaded = false;
  let attemptedInsert = false;
  return async () => {
    if (attemptedInsert && await alreadyPublished()) return 'published';
    if (!uploaded) {
      const { error } = await upload();
      // This operation uses an immutable file and a path unique to this attempt.
      if (error && error.status !== 409 && error.statusCode !== '409' && error.statusCode !== 'Duplicate') return 'upload-error';
      uploaded = true;
    }
    attemptedInsert = true;
    const { error } = await insert();
    if (!error || (error.code === '23505' && await alreadyPublished())) return 'published';
    return 'publication-uncertain';
  };
}
