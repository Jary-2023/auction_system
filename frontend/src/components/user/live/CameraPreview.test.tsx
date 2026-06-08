import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CameraPreview } from '@/components/user/live/CameraPreview';

vi.mock('@/hooks/useUserCamera', () => ({
  useUserCamera: () => ({
    videoRef: { current: null },
    cameraState: 'unsupported',
    cameraError: '当前环境不支持摄像头访问',
    restartCamera: vi.fn(),
    stopCamera: vi.fn(),
  }),
}));

describe('CameraPreview', () => {
  it('shows fallback and error state', () => {
    render(<CameraPreview enabled fallbackImage="/fallback.png" alt="test" />);
    expect(screen.getByAltText('test')).toBeInTheDocument();
    expect(screen.getByText('当前环境不支持摄像头访问')).toBeInTheDocument();
  });
});
