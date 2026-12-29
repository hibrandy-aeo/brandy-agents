import { useState, useEffect, useRef, useCallback } from 'react';
import { Row } from '../../brandy/settings/rows';
import { Btn } from '../../brandy/ui';

interface MicrophoneSelectorProps {
  selectedDeviceId: string | null;
  onDeviceChange: (deviceId: string | null) => void;
}

const TEST_DURATION_MS = 5000;

export const MicrophoneSelector = ({
  selectedDeviceId,
  onDeviceChange,
}: MicrophoneSelectorProps) => {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [hasPermission, setHasPermission] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [vuLevel, setVuLevel] = useState(0);

  const testStreamRef = useRef<MediaStream | null>(null);
  const testCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);
  const testTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const testGenerationRef = useRef(0);

  const enumerate = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all.filter((d) => d.kind === 'audioinput');
      setHasPermission(inputs.some((d) => d.label !== ''));
      setDevices(inputs);
    } catch (e) {
      console.error('Failed to enumerate devices:', e);
    }
  }, []);

  useEffect(() => {
    enumerate();
    navigator.mediaDevices.addEventListener('devicechange', enumerate);
    return () => navigator.mediaDevices.removeEventListener('devicechange', enumerate);
  }, [enumerate]);

  const requestPermission = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      await enumerate();
    } catch (e) {
      console.error('Microphone permission denied:', e);
    }
  };

  const stopTest = useCallback(() => {
    testGenerationRef.current += 1;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (testTimerRef.current) clearTimeout(testTimerRef.current);
    testTimerRef.current = null;
    testCtxRef.current?.close();
    testCtxRef.current = null;
    testStreamRef.current?.getTracks().forEach((t) => t.stop());
    testStreamRef.current = null;
    setIsTesting(false);
    setVuLevel(0);
  }, []);

  const startTest = async () => {
    stopTest();
    const generation = testGenerationRef.current;
    setIsTesting(true);

    try {
      const constraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      };
      if (selectedDeviceId) {
        constraints.deviceId = { exact: selectedDeviceId };
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: constraints });
      if (testGenerationRef.current !== generation) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      testStreamRef.current = stream;

      const ctx = new AudioContext();
      testCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const poll = () => {
        if (testGenerationRef.current !== generation) return;

        analyser.getByteTimeDomainData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const v = (dataArray[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / dataArray.length);
        setVuLevel(Math.min(1, rms * 5));
        rafRef.current = requestAnimationFrame(poll);
      };

      rafRef.current = requestAnimationFrame(poll);
      testTimerRef.current = setTimeout(() => {
        if (testGenerationRef.current === generation) stopTest();
      }, TEST_DURATION_MS);
    } catch (e) {
      if (testGenerationRef.current !== generation) return;

      console.error('Mic test failed:', e);
      stopTest();
    }
  };

  useEffect(() => {
    return () => stopTest();
  }, [stopTest]);

  if (!hasPermission) {
    return (
      <Row title="Microphone" help="Allow it once to see the microphones here.">
        <Btn onClick={() => void requestPermission()}>Allow the microphone</Btn>
      </Row>
    );
  }

  const known = devices.some((device) => device.deviceId === selectedDeviceId);
  return (
    <Row
      title="Microphone"
      help={
        isTesting ? (
          <span className="b-meter b-tall b-mictest" role="status" aria-label="Say something">
            <i className="b-go" style={{ width: `${vuLevel * 100}%` }} />
          </span>
        ) : undefined
      }
    >
      <select
        className="b-input b-short"
        aria-label="Microphone"
        value={known ? selectedDeviceId! : ''}
        onChange={(event) => onDeviceChange(event.target.value || null)}
      >
        <option value="">The one the computer uses</option>
        {devices.map((device, index) => (
          <option key={device.deviceId} value={device.deviceId}>
            {device.label || `Microphone ${index + 1}`}
          </option>
        ))}
      </select>
      <Btn icon="mic" onClick={() => (isTesting ? stopTest() : void startTest())}>
        {isTesting ? 'Stop' : 'Test'}
      </Btn>
    </Row>
  );
};
