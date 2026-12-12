function stopStream(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

export async function openCallDevice(kind) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: kind === 'video' ? { facingMode: 'user' } : false,
    audio: kind === 'audio',
  });
  const track = stream.getTracks()[0];
  if (!track) throw new Error('Устройство недоступно.');
  return track;
}

function drawLocalVideo(canvas, getCamera, getVideo) {
  const context = canvas.getContext('2d');
  const paint = () => {
    context.fillStyle = '#171717';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const video = getVideo();
    if (!getCamera() || !video?.videoWidth || video.readyState < 2) return;
    const scale = Math.min(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
    const width = video.videoWidth * scale;
    const height = video.videoHeight * scale;
    context.drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  };
  paint();
  return window.setInterval(paint, 50);
}

export async function createCallCapture({ source, getCamera, getVideo }) {
  const context = new AudioContext();
  let display;
  let output;
  let drawTimer;
  let microphoneNode;
  const remoteNodes = new Map();
  const close = () => {
    window.clearInterval(drawTimer);
    stopStream(display);
    stopStream(output);
    if (context.state !== 'closed') void context.close().catch(() => {});
  };

  try {
    const resumed = context.resume();
    if (source === 'screen') {
      [display] = await Promise.all([
        navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).then((stream) => {
          display = stream;
          return stream;
        }),
        resumed.catch(() => {}),
      ]);
      if (display.getVideoTracks().every((track) => track.readyState === 'ended')) throw new Error('Захват экрана завершён.');
    } else {
      await resumed;
    }

    const destination = context.createMediaStreamDestination();
    const displayAudio = display?.getAudioTracks() || [];
    if (displayAudio.length) {
      context.createMediaStreamSource(new MediaStream(displayAudio)).connect(destination);
    }

    let videoTracks = display?.getVideoTracks() || [];
    if (source === 'devices') {
      const canvas = document.createElement('canvas');
      canvas.width = 960;
      canvas.height = 540;
      if (!canvas.captureStream) throw new Error('Браузер не поддерживает запись камеры в комнате.');
      drawTimer = drawLocalVideo(canvas, getCamera, getVideo);
      videoTracks = canvas.captureStream(20).getVideoTracks();
    }

    output = new MediaStream([...videoTracks, ...destination.stream.getAudioTracks()]);
    return {
      stream: output,
      displayTrack: display?.getVideoTracks()[0],
      hasDisplayAudio: Boolean(displayAudio.length),
      syncMicrophone(track) {
        microphoneNode?.disconnect();
        microphoneNode = track ? context.createMediaStreamSource(new MediaStream([track])) : null;
        microphoneNode?.connect(destination);
      },
      syncRemoteAudio(tracks) {
        for (const [track, node] of remoteNodes) {
          if (!tracks.includes(track)) {
            node.disconnect();
            remoteNodes.delete(track);
          }
        }
        for (const track of tracks) {
          if (remoteNodes.has(track)) continue;
          const node = context.createMediaStreamSource(new MediaStream([track]));
          node.connect(destination);
          remoteNodes.set(track, node);
        }
      },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}

export function createCallRecorder(stream) {
  const formats = stream.getVideoTracks().length
    ? ['video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm']
    : ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg', 'audio/webm'];
  const mimeType = formats.find((type) => MediaRecorder.isTypeSupported(type));
  return mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
}

export function makeCallRecording(chunks, mimeType, source) {
  const audioOnly = source === 'voice';
  const type = mimeType || chunks[0]?.type || (audioOnly ? 'audio/webm' : 'video/webm');
  const extension = type.includes('mp4') ? (audioOnly ? 'm4a' : 'mp4') : type.includes('ogg') ? 'ogg' : 'webm';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return new File(chunks, `${audioOnly ? 'Голосовая-встреча' : 'Встреча'}-${stamp}.${extension}`, { type });
}
