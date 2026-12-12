import React, { useEffect, useRef } from 'react';
import { Track } from 'livekit-client';

function RemoteElement({ item }) {
  const element = useRef(null);
  useEffect(() => {
    const target = element.current;
    item.track.attach(target);
    return () => item.track.detach(target);
  }, [item]);
  return item.track.kind === Track.Kind.Audio
    ? <audio autoPlay ref={element} />
    : <video ref={element} autoPlay playsInline className="aspect-video w-full rounded-xl bg-black object-contain" aria-label={`Камера · ${item.name}`} />;
}

export function RemoteMedia({ tracks, connected, onPlayAudio }) {
  if (!connected) return null;
  return (
    <section className="space-y-2" aria-label="Подключённые участники">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#A1A1A6]">{tracks.length ? 'Дорожки участников' : 'Ожидаем звук и видео участников'}</p>
        <button type="button" onClick={onPlayAudio} className="rounded-full border border-[#414145] px-3 py-1.5 text-xs">Включить звук</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {tracks.map((item) => <RemoteElement key={item.id} item={item} />)}
      </div>
    </section>
  );
}
