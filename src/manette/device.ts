// Petites aides navigateur pour le téléphone : plein écran, paysage, écran toujours allumé.

type WakeLockSentinel = { release(): Promise<void> };
type NavigatorWithWakeLock = Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLockSentinel> } };
type OrientationWithLock = ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> };

let wake: WakeLockSentinel | null = null;

async function requestWake(): Promise<void> {
  try { wake = (await (navigator as NavigatorWithWakeLock).wakeLock?.request('screen')) ?? null; } catch { wake = null; }
}

/** Garde l'écran allumé, sans plein écran ni paysage. */
export function keepAwake(): void { void requestWake(); }

/** À appeler pendant un geste de l'utilisateur (un appui sur un bouton). */
export async function enterGameMode(): Promise<void> {
  void requestWake();
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await (screen.orientation as OrientationWithLock | undefined)?.lock?.('landscape');
  } catch {
    // iPhone et certains navigateurs refusent : on affiche simplement « tourne ton téléphone ».
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wake) void requestWake();
});
