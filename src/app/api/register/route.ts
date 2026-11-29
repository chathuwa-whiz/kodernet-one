import { corsPreflightResponse, handlePosPost } from '@/modules/licensing/http';
import { registerPosDevice } from '@/modules/licensing/pos-protocol';

export function OPTIONS() {
  return corsPreflightResponse();
}

export function POST(request: Request) {
  return handlePosPost(request, registerPosDevice);
}
