/**
 * Telymon+ — M3U / IPTV player for Android TV, Android, Apple TV and iOS.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppStoreProvider, useApp } from './src/storage/AppStore';
import { ALL, HomeScreen, type HomeState } from './src/screens/HomeScreen';
import { PlayerScreen } from './src/screens/PlayerScreen';
import { PlaylistsScreen } from './src/screens/PlaylistsScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { GuideScreen } from './src/screens/GuideScreen';
import type { Channel } from './src/m3u/types';
import { CrashReport } from './src/components/CrashReport';
import { colors } from './src/theme';

type Route =
  | { name: 'home' }
  | { name: 'playlists' }
  | { name: 'player'; list: Channel[]; index: number }
  | {
      name: 'guide';
      list: Channel[];
      focusId?: string;
      /** Where ATRÁS goes back to */
      from: 'home' | 'player';
    };

function Root() {
  const app = useApp();
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [home, setHome] = useState<HomeState>({ section: ALL, query: '' });
  const goHome = useCallback(() => setRoute({ name: 'home' }), []);
  const changeHome = useCallback(
    (next: Partial<HomeState>) => setHome(h => ({ ...h, ...next })),
    [],
  );

  // A different playlist has different categories: start from "all channels"
  useEffect(() => {
    setHome({ section: ALL, query: '' });
  }, [app.active?.id]);

  const leaveGuide = useCallback(() => {
    if (route.name !== 'guide') return;
    if (route.from === 'player') {
      const index = Math.max(
        0,
        route.list.findIndex(c => c.id === route.focusId),
      );
      setRoute({ name: 'player', list: route.list, index });
    } else goHome();
  }, [route, goHome]);

  // Back on the remote / Android back: return to the channel grid (the player handles its own)
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (route.name === 'playlists') {
        goHome();
        return true;
      }
      if (route.name === 'guide') {
        leaveGuide();
        return true;
      }
      return false; // on home: let Android close the app
    });
    return () => sub.remove();
  }, [route.name, goHome, leaveGuide]);

  if (!app.booted) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (app.playlists.length === 0) return <WelcomeScreen />;

  switch (route.name) {
    case 'player':
      return (
        <PlayerScreen
          list={route.list}
          startIndex={route.index}
          onClose={lastId => {
            changeHome({ focusId: lastId });
            goHome();
          }}
          onOpenGuide={(list, channelId) =>
            setRoute({
              name: 'guide',
              list,
              focusId: channelId,
              from: 'player',
            })
          }
        />
      );
    case 'guide':
      return (
        <GuideScreen
          list={route.list}
          focusId={route.focusId}
          onPlay={(list, index) => setRoute({ name: 'player', list, index })}
          onBack={leaveGuide}
        />
      );
    case 'playlists':
      return <PlaylistsScreen onBack={goHome} />;
    default:
      return (
        <HomeScreen
          state={home}
          onChange={changeHome}
          onPlay={(list, index) => setRoute({ name: 'player', list, index })}
          onManagePlaylists={() => setRoute({ name: 'playlists' })}
          onOpenGuide={list =>
            setRoute({
              name: 'guide',
              list,
              focusId: home.focusId,
              from: 'home',
            })
          }
        />
      );
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor={colors.background} />
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <AppStoreProvider>
          <Root />
        </AppStoreProvider>
        <CrashReport />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
});
