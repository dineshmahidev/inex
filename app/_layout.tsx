import 'react-native-reanimated';
import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useRef } from 'react';
import * as SystemUI from 'expo-system-ui';
import * as Notifications from 'expo-notifications';
import { DatabaseProvider, useDatabase } from '@/context/DatabaseContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { requestNotificationPermissions, initNotifications } from '@/utils/notifications';
import { saveNotification } from '@/utils/notificationStore';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AnimatedSplash from '@/components/AnimatedSplash';
import { Text as RNText, TextInput as RNTextInput, Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';

// Apply the design-system font globally so every screen uses Plus Jakarta Sans.
(RNText as any).defaultProps = (RNText as any).defaultProps || {};
(RNText as any).defaultProps.style = [{ fontFamily: 'PlusJakartaSans_400Regular' }];
(RNTextInput as any).defaultProps = (RNTextInput as any).defaultProps || {};
(RNTextInput as any).defaultProps.style = [{ fontFamily: 'PlusJakartaSans_400Regular' }];
import { useFonts, Poppins_100Thin, Poppins_200ExtraLight, Poppins_300Light, Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold, Poppins_800ExtraBold, Poppins_900Black } from '@expo-google-fonts/poppins';
import { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/** Determines the app route to navigate to based on notification data */
function resolveRoute(data: Record<string, any> | undefined): string | null {
  if (!data) return null;
  const type = data.type as string | undefined;
  if (type === 'reminder')  return '/(tabs)/reminders';
  if (type === 'habit') {
    return data.id ? `/habit/${data.id}` : '/(tabs)/index';
  }
  if (type === 'todo')      return '/(tabs)/todo';
  if (type === 'voice')     return '/voice-notes';
  return null;
}

function AppContent() {
  const { isLoading, Colors, restoreNotice, clearRestoreNotice } = useDatabase();
  const [fontsLoaded, fontError] = useFonts({
    Poppins_100Thin,
    Poppins_200ExtraLight,
    Poppins_300Light,
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
    Poppins_900Black,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const router = useRouter();
  const [dbReady, setDbReady]       = useState(false);
  const [animDone, setAnimDone]     = useState(false);
  const [minSplashDone, setMinSplashDone] = useState(false);

  // ── Capture notifications received while app is open ────────────────────
  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener(async (n) => {
      const type = (n.request.content.data?.type as AppNotifType) || 'general';
      await saveNotification({
        title:    n.request.content.title  || 'Notification',
        body:     n.request.content.body   || '',
        type,
        entityId: n.request.content.data?.id as string | undefined,
      });
    });
    return () => sub.remove();
  }, []);

  // ── Navigate when user taps a notification ───────────────────────────────
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(async (response) => {
      const data = response.notification.request.content.data as Record<string, any>;
      const type = (data?.type as AppNotifType) || 'general';

      // Save to inbox first
      await saveNotification({
        title:    response.notification.request.content.title || 'Notification',
        body:     response.notification.request.content.body  || '',
        type,
        entityId: data?.id as string | undefined,
      });

      // Deep-link to the relevant screen
      const route = resolveRoute(data);
      if (route) {
        // Small delay to let the app fully mount
        setTimeout(() => {
          try { router.push(route as any); } catch {}
        }, 500);
      }
    });
    return () => sub.remove();
  }, [router]);

  // ── Startup ───────────────────────────────────────────────────────────────
  useEffect(() => {
    async function nativeInit() {
      try {
        try {
          await requestNotificationPermissions();
          await initNotifications();
        } catch (error) {
          console.warn('Notification init failed:', error);
        }
        try {
          const mobileAds = require('react-native-google-mobile-ads').default;
          await mobileAds().initialize();
        } catch (e) {}
      } catch (error) {
        console.error('Native init error:', error);
      }
    }
    nativeInit();
  }, []);

  useEffect(() => {
    if (Colors?.background) {
      SystemUI.setBackgroundColorAsync(Colors.background).catch(() => {});
    }
  }, [Colors?.background]);

  useEffect(() => {
    const timer = setTimeout(() => setMinSplashDone(true), 2500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isLoading && minSplashDone) setDbReady(true);
  }, [isLoading, minSplashDone]);

  useEffect(() => {
    const fallback = setTimeout(() => { setDbReady(true); setAnimDone(true); }, 8000);
    return () => clearTimeout(fallback);
  }, []);

  const showSplash = !animDone || !dbReady || (!fontsLoaded && !fontError);
  if (showSplash) {
    return <AnimatedSplash ready={dbReady} onFinish={() => setAnimDone(true)} color={Colors.primary} />;
  }

  return (
    <ThemeProvider value={DarkTheme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="chat" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="lock" />
        <Stack.Screen name="portfolio" />
        <Stack.Screen name="splash-transition" />
        <Stack.Screen name="notes" options={{ presentation: 'modal' }} />
        <Stack.Screen name="voice-notes" options={{ presentation: 'modal' }} />
        <Stack.Screen name="add-habit" options={{ presentation: 'modal' }} />
        <Stack.Screen name="habit/[id]" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="manifestation" />
        <Stack.Screen name="notification-center" />
      </Stack>
      <StatusBar style="light" />

      {/* Old data auto-restore notice */}
      <Modal visible={!!restoreNotice} transparent animationType="fade" onRequestClose={clearRestoreNotice}>
        <View style={noticeStyles.overlay}>
          <View style={noticeStyles.card}>
            <Text style={noticeStyles.emoji}>💾</Text>
            <Text style={noticeStyles.title}>Old data restored</Text>
            <Text style={noticeStyles.sub}>Tracksy found your saved backup and loaded it.</Text>
            {!!restoreNotice?.path && (
              <View style={noticeStyles.pathBox}>
                <Text style={noticeStyles.pathLabel}>SAVED IN</Text>
                <Text style={noticeStyles.pathTxt} numberOfLines={2}>{restoreNotice.path}</Text>
              </View>
            )}
            {!!restoreNotice && (
              <View style={noticeStyles.row}>
                {restoreNotice.counts.transactions > 0 && <Text style={noticeStyles.chip}>💸 {restoreNotice.counts.transactions} transactions</Text>}
                {restoreNotice.counts.reminders > 0 && <Text style={noticeStyles.chip}>🔔 {restoreNotice.counts.reminders} bills</Text>}
                {restoreNotice.counts.todos > 0 && <Text style={noticeStyles.chip}>✅ {restoreNotice.counts.todos} tasks</Text>}
                {restoreNotice.counts.habits > 0 && <Text style={noticeStyles.chip}>🔥 {restoreNotice.counts.habits} habits</Text>}
                {restoreNotice.counts.notes > 0 && <Text style={noticeStyles.chip}>📝 {restoreNotice.counts.notes} notes</Text>}
                {restoreNotice.counts.voiceNotes > 0 && <Text style={noticeStyles.chip}>🎙 {restoreNotice.counts.voiceNotes} voice notes</Text>}
              </View>
            )}
            <TouchableOpacity style={[noticeStyles.btn, { backgroundColor: Colors.primary }]} onPress={clearRestoreNotice} activeOpacity={0.85}>
              <Text style={noticeStyles.btnTxt}>Great, thanks</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ThemeProvider>
  );
}

const noticeStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { width: '100%', backgroundColor: '#34343B', borderRadius: 26, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', shadowColor: '#000', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.4, shadowRadius: 24, elevation: 10 },
  emoji: { fontSize: 40, marginBottom: 8 },
  title: { fontSize: 20, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3, marginBottom: 6 },
  sub: { fontSize: 13, color: 'rgba(255,255,255,0.62)', textAlign: 'center', lineHeight: 19, marginBottom: 14 },
  pathBox: { width: '100%', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 14, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  pathLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 1.2, color: 'rgba(255,255,255,0.45)', marginBottom: 4 },
  pathTxt: { fontSize: 12, fontWeight: '600', color: '#FFFFFF', lineHeight: 17 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginBottom: 18 },
  chip: { fontSize: 11, fontWeight: '700', color: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, overflow: 'hidden' },
  btn: { width: '100%', paddingVertical: 14, borderRadius: 16, alignItems: 'center' },
  btnTxt: { color: '#FFF', fontSize: 15, fontWeight: '800' },
});

type AppNotifType = 'reminder' | 'habit' | 'todo' | 'voice' | 'general';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <DatabaseProvider>
        <LanguageProvider>
          <AppContent />
        </LanguageProvider>
      </DatabaseProvider>
    </SafeAreaProvider>
  );
}
