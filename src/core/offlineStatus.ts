import { useEffect, useState } from 'react';

export const SW_STATUS_EVENT = 'smax-sw-status-changed';

let swReadyGlobal = false;

export function isServiceWorkerSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
}

export function getServiceWorkerReady(): boolean {
  return swReadyGlobal;
}

export function markServiceWorkerReady(ready: boolean): void {
  if (swReadyGlobal === ready) return;
  swReadyGlobal = ready;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SW_STATUS_EVENT, { detail: { ready } }));
  }
}

export async function probeServiceWorkerReady(): Promise<boolean> {
  if (!isServiceWorkerSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    if (reg?.active?.state === 'activated' || navigator.serviceWorker.controller) {
      markServiceWorkerReady(true);
      return true;
    }
    const readyReg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (readyReg?.active) {
      markServiceWorkerReady(true);
      return true;
    }
  } catch {
    // ignore if restricted
  }
  return swReadyGlobal;
}

export function useOfflineReady(): boolean {
  const [ready, setReady] = useState<boolean>(() => swReadyGlobal);

  useEffect(() => {
    let active = true;
    const sync = () => {
      if (active) setReady(swReadyGlobal);
    };

    window.addEventListener(SW_STATUS_EVENT, sync);
    void probeServiceWorkerReady().then((res) => {
      if (active && res) setReady(true);
    });

    if (isServiceWorkerSupported()) {
      navigator.serviceWorker.addEventListener('controllerchange', sync);
    }

    return () => {
      active = false;
      window.removeEventListener(SW_STATUS_EVENT, sync);
      if (isServiceWorkerSupported()) {
        navigator.serviceWorker.removeEventListener('controllerchange', sync);
      }
    };
  }, []);

  return ready;
}
