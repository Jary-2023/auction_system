import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { useBidCooldown } from './useBidCooldown';

function TestHarness({ durationMs = 1000 }) {
  const cooldown = useBidCooldown(durationMs);

  return (
    <div>
      <span data-testid="state">{cooldown.isCoolingDown ? 'cooling' : 'idle'}</span>
      <span data-testid="remaining">{cooldown.remainingMs}</span>
      <button type="button" onClick={cooldown.startCooldown}>start</button>
      <button type="button" onClick={cooldown.resetCooldown}>reset</button>
    </div>
  );
}

describe('useBidCooldown', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  test('starts idle and enters cooldown after start', () => {
    render(<TestHarness durationMs={1000} />);

    expect(screen.getByTestId('state')).toHaveTextContent('idle');
    expect(Number(screen.getByTestId('remaining').textContent)).toBe(0);

    act(() => {
      screen.getByRole('button', { name: 'start' }).click();
    });

    expect(screen.getByTestId('state')).toHaveTextContent('cooling');
    expect(Number(screen.getByTestId('remaining').textContent)).toBeGreaterThan(0);
  });

  test('automatically clears cooldown after duration', () => {
    render(<TestHarness durationMs={1000} />);

    act(() => {
      screen.getByRole('button', { name: 'start' }).click();
    });

    act(() => {
      jest.advanceTimersByTime(1200);
    });

    expect(screen.getByTestId('state')).toHaveTextContent('idle');
    expect(Number(screen.getByTestId('remaining').textContent)).toBe(0);
  });

  test('can reset cooldown manually', () => {
    render(<TestHarness durationMs={1000} />);

    act(() => {
      screen.getByRole('button', { name: 'start' }).click();
    });

    expect(screen.getByTestId('state')).toHaveTextContent('cooling');

    act(() => {
      screen.getByRole('button', { name: 'reset' }).click();
    });

    expect(screen.getByTestId('state')).toHaveTextContent('idle');
    expect(Number(screen.getByTestId('remaining').textContent)).toBe(0);
  });
});
