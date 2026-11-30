import { handleMoodleRequest } from '../../../../src/server/moodle/api.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Uma disciplina grande pede várias páginas ao Moodle, uma depois da outra: até 5 minutos no total.
export const maxDuration = 300;
export function GET(request: Request): Promise<Response> { return handleMoodleRequest(request, 'metrics'); }
