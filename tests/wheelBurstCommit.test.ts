import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  cancelWheelBurstCommit,
  isWheelBurstStart,
  scheduleWheelBurstCommit,
  type WheelBurstCommitRef,
} from '../src/interaction/wheelBurstCommit';

type TimeoutId = number;

function fakeTimers() {
  let nextId = 1;
  const scheduled = new Map<TimeoutId, { callback: () => void; delay: number }>();
  const cleared: TimeoutId[] = [];

  return {
    scheduled,
    cleared,
    schedule(callback: () => void, delay: number): TimeoutId {
      const id = nextId;
      nextId += 1;
      scheduled.set(id, { callback, delay });
      return id;
    },
    clear(id: TimeoutId): void {
      cleared.push(id);
      scheduled.delete(id);
    },
  };
}

test('isWheelBurstStart detects the first wheel event in a burst', () => {
  const ref: WheelBurstCommitRef<TimeoutId> = { current: null };

  assert.equal(isWheelBurstStart(ref), true);
  ref.current = 1;
  assert.equal(isWheelBurstStart(ref), false);
});

test('scheduleWheelBurstCommit schedules one trailing commit and clears the ref when it fires', () => {
  const timers = fakeTimers();
  const ref: WheelBurstCommitRef<TimeoutId> = { current: null };
  let commits = 0;

  scheduleWheelBurstCommit(ref, timers.schedule, timers.clear, () => {
    commits += 1;
  }, 25);

  assert.equal(ref.current, 1);
  assert.equal(timers.scheduled.get(1)?.delay, 25);
  timers.scheduled.get(1)?.callback();
  assert.equal(ref.current, null);
  assert.equal(commits, 1);
});

test('scheduleWheelBurstCommit replaces an existing trailing commit timer', () => {
  const timers = fakeTimers();
  const ref: WheelBurstCommitRef<TimeoutId> = { current: null };

  scheduleWheelBurstCommit(ref, timers.schedule, timers.clear, () => undefined, 25);
  scheduleWheelBurstCommit(ref, timers.schedule, timers.clear, () => undefined, 25);

  assert.deepEqual(timers.cleared, [1]);
  assert.equal(ref.current, 2);
  assert.equal(timers.scheduled.has(1), false);
  assert.equal(timers.scheduled.has(2), true);
});

test('cancelWheelBurstCommit clears a pending timer and reports whether it cancelled', () => {
  const timers = fakeTimers();
  const ref: WheelBurstCommitRef<TimeoutId> = { current: null };
  let cancellations = 0;

  assert.equal(cancelWheelBurstCommit(ref, timers.clear, () => {
    cancellations += 1;
  }), false);
  assert.equal(cancellations, 0);

  scheduleWheelBurstCommit(ref, timers.schedule, timers.clear, () => undefined, 25);
  assert.equal(cancelWheelBurstCommit(ref, timers.clear, () => {
    cancellations += 1;
  }), true);
  assert.equal(ref.current, null);
  assert.deepEqual(timers.cleared, [1]);
  assert.equal(cancellations, 1);
});
