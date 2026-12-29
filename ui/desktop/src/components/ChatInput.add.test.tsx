import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { IntlTestWrapper } from '../i18n/test-utils';
import { ChatState } from '../types/chatState';
import { compressImageDataUrl } from '../utils/conversionUtils';
import ChatInput from './ChatInput';
import { TooltipProvider } from './ui/Tooltip';

const recorder = {
  isEnabled: false,
  dictationProvider: null,
  isRecording: false,
  isTranscribing: false,
  startRecording: vi.fn(),
  stopRecording: vi.fn(),
};
vi.mock('../hooks/useAudioRecorder', () => ({ useAudioRecorder: vi.fn() }));
vi.mock('../utils/conversionUtils', async (original) => ({
  ...(await original<typeof import('../utils/conversionUtils')>()),
  compressImageDataUrl: vi.fn(async (dataUrl: string) => dataUrl),
}));
vi.mock('./ModelAndProviderContext', () => ({ useModelAndProvider: () => ({}) }));
vi.mock('./brandy/PermissionSwitch', () => ({ PermissionSwitch: () => null }));
vi.mock('./brandy/job/ModelMenu', () => ({ ModelMenu: () => null }));
vi.mock('./brandy/job/useJobTools', () => ({ useJobTools: () => ({ tools: [] }) }));
vi.mock('./brandy/job/VoiceSheet', () => ({ VoiceSheet: () => <p>Voice setup</p> }));

const chooseFolder = vi.fn();
const capture = { places: vi.fn(), take: vi.fn(), allow: vi.fn() };

function renderComposer() {
  const handleSubmit = vi.fn();
  render(
    <IntlTestWrapper>
      <TooltipProvider>
        <ChatInput
          sessionId="test-session"
          handleSubmit={handleSubmit}
          chatState={ChatState.Idle}
          hasActiveRun={false}
          workingDir="/tmp"
          onWorkingDirChange={vi.fn()}
        />
      </TooltipProvider>
    </IntlTestWrapper>
  );
  return handleSubmit;
}

async function add(what: string) {
  await userEvent.click(screen.getByRole('button', { name: 'Add' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: what }));
}

describe('ChatInput', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    vi.mocked(useAudioRecorder).mockReturnValue(recorder);
    Object.assign(window.electron.brandy, { chooseFolder, capture });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('sends a folder along with the message', async () => {
    chooseFolder.mockResolvedValue('D:\\Shop\\Photos');
    const handleSubmit = renderComposer();

    await add('A folder');
    expect(await screen.findByText('Photos')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox'), 'Pick the best three{Enter}');

    expect(handleSubmit).toHaveBeenCalledExactlyOnceWith({
      msg: 'Pick the best three\n\nFiles to use:\n- D:\\Shop\\Photos\\',
      images: [],
    });
  });

  it('adds nothing when no folder is chosen', async () => {
    chooseFolder.mockResolvedValue(null);
    renderComposer();
    await add('A folder');
    await waitFor(() => expect(chooseFolder).toHaveBeenCalled());
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('sends a screenshot in a size that keeps text readable', async () => {
    capture.places.mockResolvedValue([
      { id: 'window:1:0', name: 'Shop page', screen: false, preview: 'data:image/png;base64,AA' },
    ]);
    capture.take.mockResolvedValue('data:image/png;base64,QUJD');
    const handleSubmit = renderComposer();

    await add('Take a screenshot');
    await userEvent.click(await screen.findByRole('button', { name: 'Shop page' }));
    await screen.findByText('Picture');
    expect(compressImageDataUrl).toHaveBeenCalledWith('data:image/png;base64,QUJD', 1568);
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(handleSubmit).toHaveBeenCalledExactlyOnceWith({
      msg: '',
      images: [{ data: 'QUJD', mimeType: 'image/png' }],
    });
  });

  it('offers the setup when speaking is not set up yet', async () => {
    renderComposer();
    await userEvent.click(screen.getByRole('button', { name: 'Speak instead of type' }));
    expect(screen.getByText('Voice setup')).toBeInTheDocument();
    expect(recorder.startRecording).not.toHaveBeenCalled();
  });

  it('listens right away once speaking is set up', async () => {
    vi.mocked(useAudioRecorder).mockReturnValue({ ...recorder, isEnabled: true });
    renderComposer();
    await userEvent.click(screen.getByRole('button', { name: /^Speak\./ }));
    expect(recorder.startRecording).toHaveBeenCalledOnce();
  });
});
