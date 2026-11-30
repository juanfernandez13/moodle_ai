import { handleMoodleRequest } from '../../../../../src/server/moodle/api.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Moodle lento: cada pedido ao Moodle espera até 60 s; a rota inteira, até 5 minutos.
export const maxDuration = 300;
export function POST(request: Request): Promise<Response> { return handleMoodleRequest(request, 'studentsConfirm'); }
