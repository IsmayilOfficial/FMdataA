import { createElement, Fragment, useEffect, useRef, useState } from 'react';

export function easeOutCubic(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return 1 - Math.pow(1 - clamped, 3);
}

export function interpolateNumber(from: number, to: number, easedProgress: number): number {
  if (!Number.isFinite(to)) return to;
  const safeFrom = Number.isFinite(from) ? from : 0;
  return safeFrom + (to - safeFrom) * Math.max(0, Math.min(1, easedProgress));
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface UseAnimatedNumberOptions {
  durationMs?: number;
  resetKey?: string | number;
  enabled?: boolean;
}

/**
 * Smoothly interpolates numeric KPI and metric values using requestAnimationFrame
 * whenever the target value changes (filters) or resetKey changes (dataset swap).
 */
export function useAnimatedNumber(
  target: number,
  options: UseAnimatedNumberOptions = {}
): number {
  const { durationMs = 460, resetKey, enabled = true } = options;
  const canAnimate =
    enabled &&
    Number.isFinite(target) &&
    durationMs > 0 &&
    typeof requestAnimationFrame === 'function' &&
    !prefersReducedMotion();

  const [displayValue, setDisplayValue] = useState<number>(() =>
    canAnimate ? 0 : target
  );
  const displayValueRef = useRef<number>(displayValue);
  const prevResetKeyRef = useRef<string | number | undefined>(resetKey);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    displayValueRef.current = displayValue;
  }, [displayValue]);

  useEffect(() => {
    if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const resetChanged = prevResetKeyRef.current !== resetKey;
    prevResetKeyRef.current = resetKey;

    if (!canAnimate) {
      displayValueRef.current = target;
      setDisplayValue(target);
      return;
    }

    const from = resetChanged ? 0 : displayValueRef.current;
    if (resetChanged && Math.abs(from) > 0) {
      displayValueRef.current = 0;
      setDisplayValue(0);
    }

    if (!Number.isFinite(from) || Math.abs(target - from) < 1e-9) {
      displayValueRef.current = target;
      setDisplayValue(target);
      return;
    }

    const startTime =
      typeof performance !== 'undefined' ? performance.now() : Date.now();

    const step = (now: number) => {
      const currentNow = typeof now === 'number' ? now : Date.now();
      const elapsed = Math.max(0, currentNow - startTime);
      const rawProgress = Math.min(1, elapsed / durationMs);
      const eased = easeOutCubic(rawProgress);
      const next = rawProgress >= 1 ? target : interpolateNumber(from, target, eased);

      displayValueRef.current = next;
      setDisplayValue(next);

      if (rawProgress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [target, resetKey, canAnimate, durationMs]);

  return canAnimate ? displayValue : target;
}

interface AnimatedMetricTextProps {
  value: number;
  format: (value: number) => string;
  durationMs?: number;
  resetKey?: string | number;
  enabled?: boolean;
}

export function AnimatedMetricText({
  value,
  format,
  durationMs = 460,
  resetKey,
  enabled = true,
}: AnimatedMetricTextProps) {
  const animated = useAnimatedNumber(value, { durationMs, resetKey, enabled });
  return createElement(Fragment, null, format(animated));
}
