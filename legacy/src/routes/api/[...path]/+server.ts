import type { RequestHandler } from '@sveltejs/kit';
import { app } from '$lib/server/api/app';

const handleRequest: RequestHandler = ({ request }) => app.fetch(request);

export const GET = handleRequest;
export const POST = handleRequest;
export const PUT = handleRequest;
export const PATCH = handleRequest;
export const DELETE = handleRequest;
export const OPTIONS = handleRequest;
export const HEAD = handleRequest;
