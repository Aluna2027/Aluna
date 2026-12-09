begin;

revoke execute on function public.sync_campaign_mission_finances()
from public, anon, authenticated;

commit;
