export function GET() {
  const team = process.env.ALUNA_APPLE_TEAM_ID;
  if (!team || !/^[A-Z0-9]{10}$/.test(team)) return new Response(null, {status:404});
  const paths = ['/people/*','/organizations/*','/communities/*','/posts/*','/missions/*',
    '/fundraising/*','/c/*','/f/*','/auth/callback','/auth/confirm'];
  return Response.json({applinks:{apps:[],details:[{appID:team+'.network.aluna.app',paths}]}});
}
