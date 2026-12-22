export type AdministratorProfile = {
  first_name: string | null;
  last_name: string | null;
  display_name: string | null;
};

export function administratorFullName(profile: AdministratorProfile) {
  return [profile.first_name?.trim(), profile.last_name?.trim()].filter(Boolean).join(' ')
    || profile.display_name?.trim() || 'Unavailable administrator';
}
