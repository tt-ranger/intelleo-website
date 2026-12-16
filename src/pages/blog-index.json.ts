import { blogCard, getPublished } from '../lib/content';

export async function GET() {
  return Response.json((await getPublished()).map(blogCard));
}
