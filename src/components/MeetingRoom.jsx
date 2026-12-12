import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Circle, Copy, Link2, Mic, MicOff, PhoneOff, Square, Users, Video, VideoOff } from 'lucide-react';
import QRCode from 'qrcode';
import { createCallCapture, createCallRecorder, makeCallRecording, openCallDevice } from '../services/conferenceMedia';
import { formatRecordingTime } from '../services/meetingReports';
import { downloadBlob } from '../services/reportExport';
import { Room as LiveRoom, RoomEvent, Track } from 'livekit-client';
import { RemoteMedia } from './RemoteMedia';
import { MeetingCallLink } from './MeetingCallLink';

const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-[#121212] hover:bg-[#E5E5E7] disabled:opacity-50 cursor-pointer';
const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#45454A] px-4 py-2.5 text-sm font-medium hover:bg-[#303030] disabled:opacity-50 cursor-pointer';

function Invitation({ url }) {
  const [feedback, setFeedback] = useState('');
  const [method, setMethod] = useState('link');
  const [qr, setQr] = useState(null);
  const [qrError, setQrError] = useState(false);
  const localOnly = ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);
  const inputRef = useRef(null);

  useEffect(() => {
    if (method !== 'qr' || localOnly) return;
    let active = true;
    setQr(null);
    setQrError(false);
    QRCode.toDataURL(url, { width: 224, margin: 4, errorCorrectionLevel: 'M' })
      .then((value) => { if (active) setQr(value); })
      .catch(() => { if (active) setQrError(true); });
    return () => { active = false; };
  }, [url, method, localOnly]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback('Ссылка скопирована.');
    } catch {
      inputRef.current?.focus();
      inputRef.current?.select();
      setFeedback('Скопируйте выделенную ссылку.');
    }
  }

  return (
    <div className="space-y-2">
      <div className="inline-flex gap-1 rounded-lg border border-[#383838] bg-[#181818] p-0.5" role="group" aria-label="Способ приглашения">
        {[['link', 'Ссылка'], ['qr', 'QR-код']].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={method === id} onClick={() => setMethod(id)}
            className={`min-h-9 rounded-md px-3 text-xs cursor-pointer ${method === id ? 'bg-[#303030] text-white' : 'text-[#A1A1A6]'}`}>
            {label}
          </button>
        ))}
      </div>
      {method === 'qr' ? (
        <div className="grid justify-items-center gap-2 rounded-lg border border-[#383838] bg-[#181818] px-2 py-3">
          {qr ? <img src={qr} alt="QR-код для входа в комнату" width="224" height="224" className="h-auto w-full max-w-56 rounded-md" /> : (
            <p role="status" className="text-xs text-[#D1D1D6]">
              {localOnly ? 'Для приглашения телефона нужен адрес стенда в общей сети.' : qrError ? 'QR-код не сформирован. Используйте ссылку.' : 'Готовим QR-код…'}
            </p>
          )}
          {qr && <p className="text-center text-xs text-[#A1A1A6]">Откройте камеру телефона и наведите её на код.</p>}
        </div>
      ) : <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          aria-label="Ссылка-приглашение"
          readOnly
          value={url}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#414145] bg-[#181818] px-3 text-base text-[#D1D1D6]"
        />
        <button type="button" onClick={copy} aria-label="Скопировать приглашение" className={secondary}>
          <Copy className="size-4" aria-hidden="true" /><span className="hidden sm:inline">Копировать</span>
        </button>
      </div>}
      {method === 'link' && feedback && <p role="status" className="text-xs text-[#D1D1D6]">{feedback}</p>}
    </div>
  );
}

function DeviceButton({ enabled, disabled, Icon, OffIcon, label, onClick }) {
  const CurrentIcon = enabled ? Icon : OffIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={enabled}
      className={`flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-full border px-3 text-xs font-medium disabled:opacity-50 cursor-pointer sm:px-4 sm:text-sm ${enabled ? 'border-[#5C5C60] bg-[#303030] hover:bg-[#393939]' : 'border-red-400/30 bg-red-500/10 text-red-300 hover:bg-red-500/20'}`}
    >
      <CurrentIcon className="size-4 shrink-0" aria-hidden="true" />
      <span>{label} <span className="text-current">{enabled ? 'вкл.' : 'выкл.'}</span></span>
    </button>
  );
}

export function MeetingRoom({ meeting, employees, inviteUrl, initialInvitees = meeting.participants, isHost, onInviteesChange, onConnect, onSave, onClose, user }) {
  const [entered, setEntered] = useState(false);
  const [remote, setRemote] = useState([]);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [invitees, setInvitees] = useState(initialInvitees);
  const [camera, setCamera] = useState(false);
  const [microphone, setMicrophone] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [stage, setStage] = useState('idle');
  const [recordSource, setRecordSource] = useState('devices');
  const [elapsed, setElapsed] = useState(0);
  const [issue, setIssue] = useState('');
  const [capturedFile, setCapturedFile] = useState(null);
  const previewRef = useRef(null);
  const devicesRef = useRef({ video: null, audio: null });
  const captureRef = useRef(null);
  const recorderRef = useRef(null);
  const mountedRef = useRef(false);
  const liveRoomRef = useRef(null);
  const recording = stage === 'recording';
  const busy = stage === 'asking' || stage === 'saving';
  const hasScreenCapture = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = null;
        recorder.stop();
      }
      captureRef.current?.close();
      void liveRoomRef.current?.disconnect();
      Object.values(devicesRef.current).forEach((track) => track?.stop());
    };
  }, []);

  useEffect(() => {
    if (previewRef.current) {
      previewRef.current.srcObject = camera && devicesRef.current.video
        ? new MediaStream([devicesRef.current.video])
        : null;
    }
  }, [camera]);

  useEffect(() => {
    if (!recording) return;
    const start = performance.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((performance.now() - start) / 1000)), 300);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (!recording && stage !== 'saving' && stage !== 'retry') return;
    const guard = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [recording, stage]);

  useEffect(() => {
    captureRef.current?.syncRemoteAudio(remote.filter((item) => item.track.kind === Track.Kind.Audio).map((item) => item.track.mediaStreamTrack));
  }, [remote]);

  async function enterRoom() {
    if (!onConnect) {
      setEntered(true);
      return;
    }
    setConnecting(true);
    setIssue('');
    const room = new LiveRoom({ adaptiveStream: true, dynacast: true });
    liveRoomRef.current = room;
    room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      setRemote((items) => [...items.filter((item) => item.id !== publication.trackSid),
        { id: publication.trackSid, track, name: participant.name || participant.identity }]);
    });
    room.on(RoomEvent.TrackUnsubscribed, (_, publication) => {
      setRemote((items) => items.filter((item) => item.id !== publication.trackSid));
    });
    room.on(RoomEvent.Disconnected, () => {
      if (mountedRef.current) { setConnected(false); setRemote([]); setEntered(false); }
    });
    try {
      const { url, token } = await onConnect();
      if (!mountedRef.current) return;
      await room.connect(url, token);
      if (!mountedRef.current) {
        await room.disconnect();
        return;
      }
      for (const [kind, track] of Object.entries(devicesRef.current)) {
        if (track) await room.localParticipant.publishTrack(track, { source: kind === 'video' ? Track.Source.Camera : Track.Source.Microphone });
      }
      await room.startAudio().catch(() => {});
      setConnected(true);
      setEntered(true);
    } catch (connectError) {
      await room.disconnect().catch(() => {});
      liveRoomRef.current = null;
      if (mountedRef.current) {
        const message = connectError.message || '';
        let description = message || 'Не удалось подключиться к созвону.';
        if (/peer.?connection|ice connection|media connection|failed to establish.*pc/i.test(message)) {
          description = 'Сервер комнаты ответил, но WebRTC не смог подключить звук и видео. Проверьте прямой доступ в общей сети к UDP 7882 или TCP 7881.';
        } else if (/timed out|could not establish signal|connection refused|websocket/i.test(message)) {
          description = 'Не удалось открыть WebSocket комнаты. Проверьте, что HTTPS-адрес стенда открывается без ошибки сертификата и локальный адрес идёт напрямую.';
        }
        setIssue(description);
      }
    } finally {
      if (mountedRef.current) setConnecting(false);
    }
  }

  async function toggleDevice(kind) {
    const setEnabled = kind === 'video' ? setCamera : setMicrophone;
    const current = devicesRef.current[kind];
    const disable = () => {
      const track = devicesRef.current[kind];
      devicesRef.current[kind] = null;
      if (track && liveRoomRef.current) void liveRoomRef.current.localParticipant.unpublishTrack(track, false).catch(() => {});
      track?.stop();
      if (kind === 'audio') captureRef.current?.syncMicrophone(null);
      setEnabled(false);
    };

    if (current) {
      disable();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setIssue('Для доступа к камере и микрофону откройте сайт по HTTPS или на localhost.');
      return;
    }

    setIssue('');
    setRequesting(true);
    try {
      const track = await openCallDevice(kind);
      if (!mountedRef.current) {
        track.stop();
        return;
      }
      devicesRef.current[kind] = track;
      if (connected) await liveRoomRef.current.localParticipant.publishTrack(track, { source: kind === 'video' ? Track.Source.Camera : Track.Source.Microphone });
      if (kind === 'audio') captureRef.current?.syncMicrophone(track);
      track.addEventListener('ended', () => {
        if (devicesRef.current[kind] === track) disable();
      }, { once: true });
      setEnabled(true);
    } catch {
      disable();
      setIssue(kind === 'video' ? 'Не удалось включить камеру. Проверьте доступ в браузере.' : 'Не удалось включить микрофон. Проверьте доступ в браузере.');
    } finally {
      if (mountedRef.current) setRequesting(false);
    }
  }

  async function saveRecording(file) {
    setStage('saving');
    setIssue('');
    try {
      await onSave(file);
    } catch {
      setStage('retry');
      setIssue('Не удалось сохранить запись. Повторите сохранение или скачайте файл.');
    }
  }

  async function startRecording() {
    if (typeof MediaRecorder === 'undefined') {
      setIssue('Этот браузер не поддерживает запись встречи.');
      return;
    }
    setIssue('');
    setStage('asking');
    setElapsed(0);
    try {
      const capture = await createCallCapture({
        source: recordSource,
        getCamera: () => devicesRef.current.video,
        getVideo: () => previewRef.current,
      });
      if (!mountedRef.current) {
        capture.close();
        return;
      }
      captureRef.current = capture;
      capture.syncMicrophone(devicesRef.current.audio);
      capture.syncRemoteAudio(remote.filter((item) => item.track.kind === Track.Kind.Audio).map((item) => item.track.mediaStreamTrack));
      const recorder = createCallRecorder(capture.stream);
      recorderRef.current = recorder;
      const chunks = [];
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      const cleanup = () => {
        capture.close();
        captureRef.current = null;
        recorderRef.current = null;
      };
      recorder.onerror = () => {
        recorder.onstop = null;
        cleanup();
        setStage('idle');
        setIssue('Запись прервалась. Попробуйте снова.');
      };
      recorder.onstop = () => {
        cleanup();
        if (!mountedRef.current) return;
        if (!chunks.length) {
          setStage('idle');
          setIssue('Запись получилась пустой.');
          return;
        }
        const file = makeCallRecording(chunks, recorder.mimeType, recordSource);
        setCapturedFile(file);
        void saveRecording(file);
      };
      capture.displayTrack?.addEventListener('ended', () => {
        if (recorder.state !== 'inactive') {
          setStage('saving');
          recorder.stop();
        }
      }, { once: true });
      recorder.start(1000);
      setStage('recording');
      if (recordSource === 'screen' && !capture.hasDisplayAudio) {
        setIssue('Браузер не передаёт звук вкладки. В запись попадут доступные дорожки и включённый микрофон.');
      }
    } catch (error) {
      captureRef.current?.close();
      captureRef.current = null;
      recorderRef.current = null;
      if (!mountedRef.current) return;
      setStage('idle');
      setIssue(error?.name === 'NotAllowedError' ? 'Источник записи не был выбран.' : 'Не удалось начать запись в этом браузере.');
    }
  }

  function finish() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    setStage('saving');
    recorder.stop();
  }

  async function toggleInvitee(id) {
    const next = invitees.includes(id) ? invitees.filter((item) => item !== id) : [...invitees, id];
    try {
      await onInviteesChange(next);
      setInvitees(next);
      setIssue('');
    } catch {
      setIssue('Не удалось сохранить список приглашённых.');
    }
  }

  const participants = invitees.map((id) => employees.find((person) => person.id === id)?.name || id);
  const name = user.name || user.login;
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  const canRecord = recordSource === 'screen' || microphone || (recordSource === 'devices' && camera) || remote.some((item) => item.track.kind === Track.Kind.Audio);

  return (
    <main className="relative flex h-full w-full flex-col overflow-y-auto bg-[#181818] text-[#F5F5F5]" aria-labelledby="meeting-room-title">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#303030] bg-[#121212] px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="text-xs text-[#A1A1A6]">{entered ? 'В комнате' : 'Подготовка к встрече'}</p>
          <h1 id="meeting-room-title" className="break-words text-base font-semibold sm:text-lg">{meeting.title}</h1>
        </div>
        {stage === 'idle' && (
          <button type="button" onClick={onClose} className={secondary}>
            <ArrowLeft className="size-4" aria-hidden="true" /> К записям встреч
          </button>
        )}
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 content-start items-start gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 space-y-3">
        <section aria-label="Камера участника" className="relative flex aspect-video min-h-48 items-center justify-center overflow-hidden rounded-2xl border border-[#343434] bg-[#101010]">
          <video ref={previewRef} autoPlay playsInline muted aria-label="Изображение с вашей камеры" className={`h-full w-full scale-x-[-1] object-contain ${camera ? '' : 'hidden'}`} />
          {!camera && (
            <div className="grid justify-items-center gap-2">
              <span className="grid size-16 place-items-center rounded-full bg-[#303030] text-xl font-semibold sm:size-24 sm:text-3xl">{initials}</span>
              <span className="text-xs text-[#A1A1A6]">Камера выключена</span>
            </div>
          )}
          <p className="absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-md bg-black/75 px-2.5 py-1.5 text-xs">
            {microphone ? <Mic className="size-3.5 shrink-0" aria-hidden="true" /> : <MicOff className="size-3.5 shrink-0" aria-hidden="true" />}
            <span className="truncate">{name} · вы</span>
          </p>
          {recording && (
            <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-black/75 px-2.5 py-1 text-xs tabular-nums">
              <Circle className="size-2 fill-red-500 text-red-500" aria-hidden="true" /> Запись · {formatRecordingTime(elapsed)}
            </span>
          )}
        </section>
        <RemoteMedia tracks={remote} connected={connected} onPlayAudio={() => liveRoomRef.current?.startAudio().catch(() => setIssue('Браузер заблокировал воспроизведение звука.'))} />
        </div>

        <aside className="space-y-3.5">
          <section className="space-y-3 rounded-xl border border-[#303030] bg-[#222222] p-3.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Link2 className="size-4 text-[#A1A1A6]" aria-hidden="true" /> Приглашение</h2>
            <Invitation url={inviteUrl} />
            <p className="text-xs leading-relaxed text-[#A1A1A6]">{onConnect ? 'Ссылка открывает эту комнату для пользователя ФОРУМ ERP.' : 'Ссылка открывает комнату. Для передачи звука и видео требуется сервер LiveKit.'}</p>
          </section>

          <section className="space-y-2.5 rounded-xl border border-[#303030] bg-[#222222] p-3.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Users className="size-4 text-[#A1A1A6]" aria-hidden="true" /> Участники встречи</h2>
            <p className="text-xs text-[#D1D1D6]">{name} · {isHost ? 'организатор' : 'по приглашению'}</p>
            {participants.length > 0 && (
              <>
                <p className="text-xs text-[#A1A1A6]">В списке встречи</p>
                <ul className="space-y-1 break-words text-xs text-[#D1D1D6]">
                  {participants.map((participant, index) => <li key={invitees[index]}>{participant}</li>)}
                </ul>
              </>
            )}
            {isHost && (
              <details className="border-t border-[#383838] pt-2.5">
                <summary className="cursor-pointer text-xs font-medium text-[#F5F5F5]">Выбрать приглашённых</summary>
                <div className="mt-2 space-y-1">
                  {employees.map((person) => (
                    <label key={person.id} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-xs hover:bg-[#303030]">
                      <input type="checkbox" checked={invitees.includes(person.id)} onChange={() => toggleInvitee(person.id)} className="accent-white" />
                      {person.name}
                    </label>
                  ))}
                  <p className="pt-1 text-xs text-[#A1A1A6]">Отправьте выбранным сотрудникам ссылку из блока «Приглашение».</p>
                </div>
              </details>
            )}
          </section>
          <MeetingCallLink meetingId={meeting.id} />
        </aside>
      </div>

      <footer className="sticky bottom-0 z-10 border-t border-[#303030] bg-[#121212] px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
        <div className="mx-auto flex max-w-6xl flex-col gap-2.5">
          {issue && <p role="alert" className="text-xs text-amber-300">{issue}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <DeviceButton enabled={camera} disabled={requesting || busy || connecting} Icon={Video} OffIcon={VideoOff} label="Камера" onClick={() => toggleDevice('video')} />
            <DeviceButton enabled={microphone} disabled={requesting || busy || connecting} Icon={Mic} OffIcon={MicOff} label="Микрофон" onClick={() => toggleDevice('audio')} />
            {!entered && (
              <button type="button" disabled={requesting || connecting} onClick={enterRoom} className={primary}>
                {connecting ? 'Подключаемся…' : isHost ? 'Начать встречу' : 'Войти в комнату'}
              </button>
            )}

            {entered && isHost && stage === 'idle' && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Источник записи"
                  value={recordSource}
                  onChange={(event) => setRecordSource(event.target.value)}
                  className="min-h-11 rounded-lg border border-[#414145] bg-[#181818] px-2 text-base scheme-dark sm:text-sm"
                >
                  <option value="devices">Камера и микрофон</option>
                  <option value="voice">Только звук</option>
                  {hasScreenCapture && <option value="screen">Вкладка или экран</option>}
                </select>
                <button type="button" onClick={startRecording} disabled={requesting || !canRecord} className={primary}>
                  <Circle className="size-3.5 text-red-600" aria-hidden="true" /> Начать запись
                </button>
              </div>
            )}

            {recording && <button type="button" onClick={finish} className={primary}><Square className="size-4" aria-hidden="true" /> Завершить и сохранить</button>}
            {busy && <p role="status" className="text-xs text-[#A1A1A6]">{stage === 'asking' ? 'Подготавливаем запись…' : 'Сохраняем запись…'}</p>}
            {stage === 'retry' && capturedFile && (
              <>
                <button type="button" onClick={() => saveRecording(capturedFile)} className={primary}>Повторить сохранение</button>
                <button type="button" onClick={() => downloadBlob(capturedFile, capturedFile.name)} className={secondary}>Скачать запись</button>
                <button type="button" onClick={onClose} className={secondary}>Выйти без сохранения</button>
              </>
            )}
            {entered && stage === 'idle' && (
              <button type="button" onClick={onClose} className={`${secondary} sm:ml-auto`}><PhoneOff className="size-4" aria-hidden="true" /> {isHost ? 'Закончить встречу' : 'Покинуть комнату'}</button>
            )}
          </div>
          {entered && isHost && stage === 'idle' && !canRecord && (
            <p className="text-xs text-[#A1A1A6]">{recordSource === 'voice' ? 'Включите микрофон, чтобы начать запись звука.' : 'Включите камеру или микрофон, чтобы начать запись.'}</p>
          )}
        </div>
      </footer>
    </main>
  );
}
