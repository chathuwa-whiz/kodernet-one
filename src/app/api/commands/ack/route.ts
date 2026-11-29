import { corsPreflightResponse, handlePosPost } from '@/modules/licensing/http';
import { ackPosCommand } from '@/modules/licensing/pos-protocol';

export function OPTIONS() {
  return corsPreflightResponse();
}

export function POST(request: Request) {
  return handlePosPost(request, (payload) => ackPosCommand(payload));
}
