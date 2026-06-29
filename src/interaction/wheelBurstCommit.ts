export const WHEEL_COMMIT_DELAY = 100; // ms - collapse a wheel burst into one React commit

export interface WheelBurstCommitRef<TTimeout> {
  current: TTimeout | null;
}

export type ScheduleTimeout<TTimeout> = (callback: () => void, delay: number) => TTimeout;
export type ClearTimeout<TTimeout> = (timeout: TTimeout) => void;

export function isWheelBurstStart<TTimeout>(ref: WheelBurstCommitRef<TTimeout>): boolean {
  return ref.current === null;
}

export function scheduleWheelBurstCommit<TTimeout>(
  ref: WheelBurstCommitRef<TTimeout>,
  schedule: ScheduleTimeout<TTimeout>,
  clear: ClearTimeout<TTimeout>,
  onCommit: () => void,
  delay = WHEEL_COMMIT_DELAY,
): void {
  if (ref.current !== null) clear(ref.current);
  ref.current = schedule(() => {
    ref.current = null;
    onCommit();
  }, delay);
}

export function cancelWheelBurstCommit<TTimeout>(
  ref: WheelBurstCommitRef<TTimeout>,
  clear: ClearTimeout<TTimeout>,
  onCancel: () => void,
): boolean {
  if (ref.current === null) return false;
  clear(ref.current);
  ref.current = null;
  onCancel();
  return true;
}
