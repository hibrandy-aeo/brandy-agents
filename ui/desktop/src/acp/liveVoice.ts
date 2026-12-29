import type {
  LiveVoiceAvailabilityResponse_unstable,
  LiveVoiceStartResponse_unstable,
} from '@aaif/goose-acp-client';
import { getAcpClient } from './acpConnection';
import { setTalking } from './rest';

export async function acpGetLiveVoiceAvailability(
  sessionId?: string
): Promise<LiveVoiceAvailabilityResponse_unstable> {
  const { goose } = await getAcpClient();
  return goose.sessionLiveVoiceAvailability_unstable(sessionId ? { sessionId } : {});
}

export async function acpStartLiveVoice(
  sessionId: string,
  offerSdp: string
): Promise<LiveVoiceStartResponse_unstable> {
  const { goose } = await getAcpClient();
  const started = await goose.sessionLiveVoiceStart_unstable({
    sessionId,
    offerSdp,
  });
  setTalking(sessionId, true);
  return started;
}

export async function acpStopLiveVoice(sessionId: string, interactionId: string): Promise<void> {
  const { goose } = await getAcpClient();
  await goose.sessionLiveVoiceStop_unstable({ sessionId, interactionId });
}
