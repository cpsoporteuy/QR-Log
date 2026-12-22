import { useEffect, useState } from 'react';

type DiscreteAngle = 0 | 90 | -90 | 180;

interface DeviceOrientationConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

interface ScreenOrientationWithOptionalLock {
  unlock?: () => void;
  lock?: (orientation: OrientationLockType) => Promise<void>;
}

function getViewportAngle(): number {
  if (typeof window === 'undefined') return 0;
  if (typeof window.screen?.orientation?.angle === 'number') {
    return window.screen.orientation.angle;
  }
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === 'number' ? legacy : 0;
}

function normalizeDeltaAngle(deg: number): DiscreteAngle {
  const normalized = ((deg % 360) + 360) % 360;
  if (normalized >= 45 && normalized < 135) return 90;
  if (normalized >= 135 && normalized < 225) return 180;
  if (normalized >= 225 && normalized < 315) return -90;
  return 0;
}

export async function requestMotionPermissionIfNeeded(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const ctor = window.DeviceOrientationEvent as unknown as
    | DeviceOrientationConstructorWithPermission
    | undefined;
  if (ctor && typeof ctor.requestPermission === 'function') {
    try {
      const state = await ctor.requestPermission();
      return state === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

export function useDeviceRotation(enabled: boolean) {
  const [viewportAngle, setViewportAngle] = useState<number>(() => getViewportAngle());
  const [isLandscapeViewport, setIsLandscapeViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false,
  );
  const [physicalAngle, setPhysicalAngle] = useState<DiscreteAngle>(0);

  // Sync Screen Orientation lock/unlock preference when supported
  useEffect(() => {
    const orientation = window.screen?.orientation as unknown as
      | ScreenOrientationWithOptionalLock
      | undefined;
    if (!orientation) return;

    if (enabled) {
      try {
        orientation.unlock?.();
      } catch {
        // Unsupported in this context (e.g. non-fullscreen desktop)
      }
    } else if (typeof orientation.lock === 'function') {
      void orientation.lock('portrait').catch(() => {
        // Silently ignore when browser rejects programmatic lock
      });
    }
  }, [enabled]);

  // Listen to native viewport resize / orientation changes
  useEffect(() => {
    const updateViewport = () => {
      setViewportAngle(getViewportAngle());
      setIsLandscapeViewport(window.innerWidth > window.innerHeight);
    };

    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    window.screen?.orientation?.addEventListener?.('change', updateViewport);

    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      window.screen?.orientation?.removeEventListener?.('change', updateViewport);
    };
  }, []);

  // Track physical phone tilt with hysteresis so icons/controls stay upright even if OS rotation is locked
  useEffect(() => {
    if (!enabled) {
      setPhysicalAngle(0);
      return;
    }

    const onDeviceOrientation = (event: DeviceOrientationEvent) => {
      const { beta, gamma } = event;
      if (beta === null || gamma === null) return;

      // Ignore flat device on a table
      if (Math.abs(beta) < 20 && Math.abs(gamma) < 20) return;

      if (Math.abs(gamma) > 48 && Math.abs(beta) < 55) {
        // Phone held sideways: gamma > 0 tilts left edge up (rotate controls -90)
        setPhysicalAngle(gamma > 0 ? -90 : 90);
      } else if (beta < -45) {
        setPhysicalAngle(180);
      } else if (beta > 40 && Math.abs(gamma) < 35) {
        setPhysicalAngle(0);
      }
    };

    window.addEventListener('deviceorientation', onDeviceOrientation, { passive: true });
    return () => {
      window.removeEventListener('deviceorientation', onDeviceOrientation);
    };
  }, [enabled]);

  const relativeControlRotation: DiscreteAngle = enabled
    ? normalizeDeltaAngle(physicalAngle - viewportAngle)
    : 0;

  return {
    isLandscapeViewport: enabled && isLandscapeViewport,
    viewportAngle,
    physicalAngle: enabled ? physicalAngle : 0,
    relativeControlRotation,
  };
}
