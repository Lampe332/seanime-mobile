import '../global.css';

import { AppServices } from '@/shell/app-services';
import { PathnameTracker } from '@/lib/navigation';
import { ClientProviders } from '@/shell/client-providers';
import { Stack } from 'expo-router';
import { NavigationBar } from 'expo-navigation-bar';
import { HiddenBrowserHost } from '@/lib/hidden-browser/hidden-browser';
import { IntroStage, StartIntro } from '@/components/shared/start-intro';
import { applySystemBars, systemBarsHidden } from '@/lib/system-bars';
import { showNavigationBarAtom, showStatusBarAtom } from '@/lib/status-bar-setting';
import { playerFullscreenAtom } from '@/features/player/logic/player.atoms';
import { releaseLeftoverOrientation } from '@/features/player/logic/player-system';
import { useAtomValue } from 'jotai';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { AppState, Dimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { startDiagnostics } from '@/lib/diagnostics/collect-diagnostics';
import { applyStoredAppearance, useAppearanceSync, usePalette, useThemeColors } from '@/lib/theme/appearance';

// the stored accent colour and AMOLED black before the first frame (settings → Appearance; no violet flash)
applyStoredAppearance();

// the last log lines and error toasts, in memory for the diagnostic report (settings → Logs & cache)
startDiagnostics();

/*
 * The old app hid the bars again on every resume, window focus and fullscreen change (MainActivity.hideSystemBars at
 * :408/646/656/693/741). The components below only act when they mount or change, so a bar that came back (another app,
 * the lock screen, PiP, a turn, a window that took the focus) stayed visible over the page. Window focus is AppState's
 * Android-only "focus" event; applySystemBars bypasses RN's StatusBar record (lib/system-bars.ts). "Show status bar" and
 * "Show navigation bar" (settings → Appearance) keep their bar out of this, except in the fullscreen player; a shown
 * navigation bar is set visible again at the same moments and when the switch changes.
 */
function useKeepSystemBarsHidden(statusBarHidden: boolean, navigationBarHidden: boolean) {
  React.useEffect(() => {
    const apply = () => applySystemBars({ statusBar: statusBarHidden, navigationBar: navigationBarHidden });
    // only a change of the switches or the player sets the navigation bar here; at start app.json has it hidden already
    // and a stored "off" changes nothing, a stored "on" shows it once
    if (!navigationBarHidden) apply();
    const app = AppState.addEventListener('change', state => { if (state === 'active') apply(); });
    const focus = AppState.addEventListener('focus', apply);
    const turn = Dimensions.addEventListener('change', apply);
    return () => { app.remove(); focus.remove(); turn.remove(); };
  }, [statusBarHidden, navigationBarHidden]);
}

export default function RootLayout() {
  const showStatusBar = useAtomValue(showStatusBarAtom);
  const showNavigationBar = useAtomValue(showNavigationBarAtom);
  const playerFullscreen = useAtomValue(playerFullscreenAtom);
  const hidden = systemBarsHidden(showStatusBar, showNavigationBar, playerFullscreen);
  useKeepSystemBarsHidden(hidden.statusBar, hidden.navigationBar);
  React.useEffect(releaseLeftoverOrientation, []);
  useAppearanceSync();
  const { background } = useThemeColors();
  /* dark icons on the light page, light icons on the dark one (the player hides the bars) */
  const statusBarStyle = usePalette().mode === "light" ? "dark" : "light";
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: background }}>
      {/* The hidden page for extensions (docs/EIGENER-KERN.md §4k): nothing until one is asked for, then beneath everything */}
      <HiddenBrowserHost />
      <ClientProviders>
        <AppServices />
        {/* the path for "?" links, kept here so a navigation re-renders no page (lib/navigation.ts) */}
        <PathnameTracker />
        {/* Full screen like the old app (MainActivity.hideSystemBars): status and navigation bar hidden, a swipe from the
            edge shows them for a moment. app.json hides them already at start (expo-status-bar/-navigation-bar plugins).
            Either bar can be shown outside the fullscreen player (settings → Appearance). */}
        <StatusBar style={statusBarStyle} hidden={hidden.statusBar} />
        <NavigationBar style={statusBarStyle} hidden={hidden.navigationBar} />
        {/* the page below the intro settles in as the film opens (start-intro.tsx IntroStage) */}
        <IntroStage>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: background } }} />
        </IntroStage>
      </ClientProviders>
      {/* The film after the system splash, on a cold start only (settings → Appearance); the app loads below it */}
      <StartIntro />
    </GestureHandlerRootView>
  );
}
