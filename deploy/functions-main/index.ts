// Starts the right server program for each request (/calendar, /hr, …). Every program checks the caller itself.
const NAMES = new Set(['academy', 'admin-users', 'calendar', 'hiring', 'hr', 'leads', 'social']);

Deno.serve(async (req: Request) => {
  const name = new URL(req.url).pathname.split('/')[1];
  if (!NAMES.has(name)) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  try {
    // @ts-ignore EdgeRuntime is provided by Supabase's runtime
    const worker = await EdgeRuntime.userWorkers.create({
      servicePath: `/home/deno/functions/${name}`, memoryLimitMb: 256, workerTimeoutMs: 150_000, noModuleCache: false,
      importMapPath: null, envVars: Object.entries(Deno.env.toObject()),
    });
    return await worker.fetch(req);
  } catch (e) {
    console.error(name, e);
    return new Response(JSON.stringify({ error: 'The server had a problem. Try again in a minute.' }), { status: 500, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
  }
});
