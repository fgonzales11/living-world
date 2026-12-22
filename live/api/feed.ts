/** /feed/air and /feed/sea on Vercel (live/vercel.json sends them here): see server/src/feeds/answer.ts. */
import { answer } from '../../server/src/feeds/answer.ts';

export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams, a = await answer(q.get('kind') ?? '', q, process.env);
  return new Response(a.body, { status: a.status, headers: a.headers });
}
