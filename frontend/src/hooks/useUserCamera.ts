import { useCallback, useEffect, useRef, useState } from 'react';

export function useUserCamera(enabled: boolean) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraState, setCameraState] = useState<'idle' | 'requesting' | 'ready' | 'unsupported' | 'denied' | 'error'>('idle');
  const [cameraError, setCameraError] = useState('');

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    if (!enabled) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState('unsupported');
      setCameraError('当前环境不支持摄像头访问');
      return;
    }

    setCameraState('requesting');
    setCameraError('');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraState('ready');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        setCameraState('denied');
        setCameraError('摄像头权限被拒绝');
        return;
      }
      setCameraState('error');
      setCameraError(error instanceof Error ? error.message : '摄像头启动失败');
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled) {
      void startCamera();
    } else {
      stopCamera();
      setCameraState('idle');
      setCameraError('');
    }

    return () => {
      stopCamera();
    };
  }, [enabled, startCamera, stopCamera]);

  return {
    videoRef,
    cameraState,
    cameraError,
    restartCamera: startCamera,
    stopCamera,
  };
}
