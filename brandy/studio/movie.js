// Writes pictures into an MP4 file with the browser's own H.264 encoder, and hands it to the app.
window.movie = async ({ width, height, fps, audio }) => {
  const KEYFRAME = 2; // seconds
  let config;
  // The software encoder gives the same file on every computer. Hardware is for where it is missing.
  search: for (const hardwareAcceleration of ['prefer-software', 'no-preference'])
    for (const codec of ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a']) {
      const one = { codec, width, height, bitrate: 9_000_000, framerate: fps, hardwareAcceleration, latencyMode: 'quality' };
      if ((await VideoEncoder.isConfigSupported(one).catch(() => ({}))).supported) {
        config = one;
        break search;
      }
    }
  if (!config) throw new Error('this computer has no H.264 encoder');
  const muxer = new Mp4Muxer.Muxer({
    target: new Mp4Muxer.ArrayBufferTarget(),
    video: { codec: 'avc', width, height, frameRate: fps },
    ...(audio ? { audio } : {}),
    fastStart: 'in-memory',
  });
  let failed;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (error) => (failed = error) });
  encoder.configure(config);
  return {
    muxer,
    async add(picture, index) {
      const frame = new VideoFrame(picture, { timestamp: (index * 1e6) / fps, duration: 1e6 / fps });
      encoder.encode(frame, { keyFrame: index % (KEYFRAME * fps) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 6 && !failed) await new Promise((done) => setTimeout(done, 2));
      if (failed) throw failed;
    },
    async finish() {
      await encoder.flush();
      if (failed) throw failed;
      muxer.finalize();
      await fetch('/video', { method: 'POST', body: muxer.target.buffer });
    },
  };
};
