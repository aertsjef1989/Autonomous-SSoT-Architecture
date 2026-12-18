'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Square, Loader2 } from 'lucide-react';

interface VoiceDictateButtonProps {
  onTranscript: (polishedText: string, rawText?: string) => void;
  disabled?: boolean;
  enableHotkey?: boolean;
  compact?: boolean;
  className?: string;
}

const MAX_RECORD_SECONDS = 120;

export function VoiceDictateButton({
  onTranscript,
  disabled = false,
  enableHotkey = true,
  compact = false,
  className = '',
}: VoiceDictateButtonProps) {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanupTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(() => {
    cleanupTimers();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    setRecording(false);
  }, [cleanupTimers]);

  const startRecording = useCallback(async () => {
    if (disabled || busy || recording) return;
    setErrorMsg(null);
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Browser microphone capture unavailable.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
          ? 'audio/ogg;codecs=opus'
          : 'audio/webm';

      const recorder = new MediaRecorder(stream, {
        mimeType: preferredMime,
        audioBitsPerSecond: 24_000,
      });

      chunksRef.current = [];
      startedAtRef.current = Date.now();
      setSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: preferredMime });
        chunksRef.current = [];
        if (blob.size < 256) return;

        setBusy(true);
        try {
          const form = new FormData();
          form.append('file', blob, 'dictation.webm');
          form.append('durationSec', String(durationSec));
          const res = await fetch('/api/voice/transcribe', {
            method: 'POST',
            body: form,
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            polishedText?: string;
            rawText?: string;
            error?: string;
          };
          if (!res.ok || !data.ok || !data.polishedText) {
            setErrorMsg(data.error || `Voice error (HTTP ${res.status})`);
            return;
          }
          onTranscript(data.polishedText, data.rawText);
        } catch {
          setErrorMsg('Network error transcribing audio.');
        } finally {
          setBusy(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);

      timerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setSeconds(elapsed);
        if (elapsed >= MAX_RECORD_SECONDS) {
          stopRecording();
        }
      }, 500);
    } catch {
      setErrorMsg('Microphone permission denied.');
    }
  }, [busy, disabled, onTranscript, recording, stopRecording]);

  const toggleRecording = useCallback(() => {
    if (recording) {
      stopRecording();
    } else {
      void startRecording();
    }
  }, [recording, startRecording, stopRecording]);

  useEffect(() => {
    if (!enableHotkey || disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.code === 'Space') {
        e.preventDefault();
        toggleRecording();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [disabled, enableHotkey, toggleRecording]);

  useEffect(() => {
    return () => {
      cleanupTimers();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, [cleanupTimers]);

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={toggleRecording}
        disabled={disabled || busy}
        title={recording ? 'Stop dictation (Alt+Space)' : 'Voice dictate (Alt+Space)'}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
          recording
            ? 'border-[#F0245C] bg-[#F0245C]/15 text-[#F0245C]'
            : 'border-[#2A302C] bg-[#171A18] text-[#21E0DC] hover:border-[#21E0DC]/60'
        } disabled:opacity-50 ${className}`}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : recording ? (
          <Square className="h-3.5 w-3.5 fill-current" />
        ) : (
          <Mic className="h-3.5 w-3.5" />
        )}
        {!compact && (
          <span>
            {busy ? 'Polishing...' : recording ? `Stop (${seconds}s)` : 'Dictate (Alt+Space)'}
          </span>
        )}
      </button>
      {errorMsg && <span className="text-[11px] text-[#F59E0B]">{errorMsg}</span>}
    </div>
  );
}
