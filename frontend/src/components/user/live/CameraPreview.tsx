import { Camera, RefreshCw } from 'lucide-react';
import { AppButton } from '@/components/common/AppButton';
import { useUserCamera } from '@/hooks/useUserCamera';

interface CameraPreviewProps {
  enabled: boolean;
  fallbackImage: string;
  alt: string;
  playbackUrl?: string;
}

export function CameraPreview({ enabled, fallbackImage, alt, playbackUrl }: CameraPreviewProps) {
  const { videoRef, cameraState, cameraError, restartCamera } = useUserCamera(enabled);
  const showVideo = enabled && cameraState === 'ready';
  const showPlayback = !showVideo && Boolean(playbackUrl);

  return (
    <div className="relative h-full w-full">
      {showVideo ? (
        <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
      ) : showPlayback ? (
        <video
          src={playbackUrl}
          className="h-full w-full object-cover"
          autoPlay
          muted
          playsInline
          controls={false}
          loop
        />
      ) : (
        <img src={fallbackImage} alt={alt} className="h-full w-full object-cover opacity-85" />
      )}

      {enabled && cameraState !== 'ready' ? (
        <div className="absolute inset-x-4 bottom-4 rounded-2xl bg-black/60 p-3 text-xs text-white backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-primary" />
              <span>{cameraError || (cameraState === 'requesting' ? '正在请求摄像头权限…' : '摄像头未就绪')}</span>
            </div>
            <AppButton variant="secondary" className="h-8 rounded-xl px-3 text-xs" onClick={() => void restartCamera()}>
              <RefreshCw className="h-3.5 w-3.5" />
              重试
            </AppButton>
          </div>
        </div>
      ) : null}
    </div>
  );
}
