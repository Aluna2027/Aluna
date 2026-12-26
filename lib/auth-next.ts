export const accountDeletionDestination = '/settings?intent=delete';

const safeDestination=/^\/(?:f\/[a-z0-9-]{1,100}|c\/[0-9a-f-]{36}|cities\/[a-z0-9-]+|world-map|feed|following|missions(?:\/[0-9a-f-]{36})?|organizations\/invite\/[0-9a-f]{64}|organizations|aluna-admin|communities|fundraising|proofs|impact|donations|search)(?:\?[^#]*)?$/i;

// These exact resource paths are also valid entry points from a native link.
const linkedResource=/^\/(?:people|organizations|communities|posts|missions|fundraising\/campaigns)\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const campaignSlug=/^\/fundraising\/[a-z0-9-]{1,100}$/i;

export function safeAuthDestination(value:string){return value === accountDeletionDestination || linkedResource.test(value) || campaignSlug.test(value) || safeDestination.test(value) || /^\/privacy\/(?:original|reviewed)\/[0-9a-f-]{36}$/i.test(value) || /^\/privacy\/export\/[0-9a-f-]{36}\?token=[0-9a-f]{64}$/i.test(value) ? value : '/feed';}
