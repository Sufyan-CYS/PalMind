/**
 * PalMind mobile (trial): a thin phone app around the PalMind server of the school.
 *
 * The AI, voice and data all stay on the school computer. This app only finds that computer on the
 * Wi-Fi (scan the «شارك مع الصف» QR code or type the address) and shows PalMind full screen, with the
 * microphone allowed for spoken answers. No internet is needed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView, type WebViewNavigation, type WebViewProps } from 'react-native-webview';

// react-native-webview 14 declares `WebView<P = undefined>` with props `WebViewProps & P`; with the
// default P that intersection is `never` under TypeScript 6, so use the component with P = object.
type WebViewRef = WebView<object>;
const PalWebView = WebView as unknown as React.ComponentClass<WebViewProps & React.RefAttributes<WebViewRef>>;

const STORE_KEY = 'palmind.server';
const C = { night: '#091a22', navy: '#163847', teal: '#47d6cc', orange: '#e8ae45', cream: '#f3f0e6', red: '#ff9b8a' };

/** "192.168.1.20:8711" -> "http://192.168.1.20:8711" (no trailing slash). */
export function normaliseAddress(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  try {
    const u = new URL(s);
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

/** Is a PalMind server answering at this address? */
async function isPalMind(base: string): Promise<boolean> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(`${base}/api/health`, { signal: ctl.signal });
    const body = (await r.json()) as { app?: string };
    return body.app === 'PalMind';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export default function App() {
  const [server, setServer] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORE_KEY)
      .then(async (saved) => { if (saved && (await isPalMind(saved))) setServer(saved); })
      .finally(() => setReady(true));
  }, []);

  const connect = useCallback(async (base: string) => {
    await AsyncStorage.setItem(STORE_KEY, base);
    setServer(base);
  }, []);

  if (!ready) {
    return <View style={[styles.fill, styles.center]}><ActivityIndicator color={C.orange} size="large" /></View>;
  }
  return (
    <View style={styles.fill}>
      <StatusBar style="light" />
      {server ? <PalMindScreen base={server} onLeave={() => setServer(null)} /> : <ConnectScreen onConnect={connect} />}
    </View>
  );
}

function ConnectScreen({ onConnect }: { onConnect: (base: string) => Promise<void> }) {
  const [camPerm, askCam] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  const tryAddress = async (raw: string) => {
    const base = normaliseAddress(raw);
    if (!base) return setError('العنوان مش مفهوم. مثال: 192.168.1.20:8711');
    setBusy(true);
    setError(null);
    if (await isPalMind(base)) await onConnect(base);
    else setError('ما لقيت PalMind على هالعنوان. تأكد إنك على نفس الواي فاي، وإن المعلّم كبس «شارك مع الصف».');
    setBusy(false);
  };

  const startScan = async () => {
    const p = camPerm?.granted ? camPerm : await askCam();
    if (!p.granted) return setError('بدنا إذن الكاميرا عشان نقرأ الرمز. أو اكتب العنوان تحت.');
    handled.current = false;
    setScanning(true);
  };

  if (scanning) {
    return (
      <View style={styles.fill}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            if (handled.current) return;
            handled.current = true;
            setScanning(false);
            setAddress(data);
            void tryAddress(data);
          }}
        />
        <View style={styles.scanFrame} pointerEvents="none" />
        <Pressable style={[styles.btn, styles.btnGhost, styles.scanCancel]} onPress={() => setScanning(false)}>
          <Text style={styles.btnGhostText}>رجوع</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={[styles.fill, styles.connect]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Image source={require('./assets/logo.png')} style={styles.logo} resizeMode="contain" />
      <Text style={styles.title}>PalMind · العقل الفلسطيني</Text>
      <Text style={styles.lead}>وصّل تلفونك بمنصّة المدرسة. ما في داعي للإنترنت: بس نفس شبكة الواي فاي.</Text>

      <Pressable style={[styles.btn, styles.btnPrimary]} onPress={startScan} disabled={busy}>
        <Text style={styles.btnPrimaryText}>📷  امسح رمز «شارك مع الصف»</Text>
      </Pressable>

      <Text style={styles.or}>أو اكتب العنوان اللي على شاشة المعلّم</Text>
      <TextInput
        style={styles.input}
        value={address}
        onChangeText={setAddress}
        placeholder="192.168.1.20:8711"
        placeholderTextColor="#7f9aa3"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        onSubmitEditing={() => tryAddress(address)}
      />
      <Pressable style={[styles.btn, styles.btnGhost]} onPress={() => tryAddress(address)} disabled={busy || !address.trim()}>
        {busy ? <ActivityIndicator color={C.teal} /> : <Text style={styles.btnGhostText}>اتصل</Text>}
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
      <Text style={styles.note}>نسخة تجريبية · الذكاء الاصطناعي والصوت والبيانات على جهاز المدرسة</Text>
    </KeyboardAvoidingView>
  );
}

function PalMindScreen({ base, onLeave }: { base: string; onLeave: () => void }) {
  const web = useRef<WebViewRef>(null);
  const canGoBack = useRef(false);
  const [micPerm, askMic] = useMicrophonePermissions();
  const [failed, setFailed] = useState(false);

  // spoken answers and recitation need the microphone (asked once, the phone remembers)
  useEffect(() => { if (micPerm && !micPerm.granted && micPerm.canAskAgain) void askMic(); }, [micPerm, askMic]);

  // Android back button: go back inside PalMind; at the first page, back to the connect screen
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack.current) web.current?.goBack();
      else onLeave();
      return true;
    });
    return () => sub.remove();
  }, [onLeave]);

  if (failed) {
    return (
      <View style={[styles.fill, styles.center, styles.connect]}>
        <Text style={styles.title}>انقطع الاتصال بجهاز المدرسة</Text>
        <Text style={styles.lead}>تأكد إن جهاز المعلّم شغّال وإنك على نفس الواي فاي.</Text>
        <Pressable style={[styles.btn, styles.btnPrimary]} onPress={() => setFailed(false)}>
          <Text style={styles.btnPrimaryText}>جرّب مرة ثانية</Text>
        </Pressable>
        <Pressable style={[styles.btn, styles.btnGhost]} onPress={onLeave}>
          <Text style={styles.btnGhostText}>غيّر الجهاز</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.fill, { paddingTop: Constants.statusBarHeight }]}>
      <PalWebView
        ref={web}
        source={{ uri: `${base}/` }}
        style={styles.fill}
        originWhitelist={[`${base}*`]}
        onNavigationStateChange={(s: WebViewNavigation) => { canGoBack.current = s.canGoBack; }}
        onError={() => setFailed(true)}
        onHttpError={(e) => { if (e.nativeEvent.statusCode >= 500) setFailed(true); }}
        mediaCapturePermissionGrantType="grant"
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsBackForwardNavigationGestures
        domStorageEnabled
        javaScriptEnabled
        startInLoadingState
        renderLoading={() => <View style={[styles.fill, styles.center, StyleSheet.absoluteFill]}><ActivityIndicator color={C.orange} size="large" /></View>}
        setSupportMultipleWindows={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: C.night },
  center: { alignItems: 'center', justifyContent: 'center' },
  connect: { paddingHorizontal: 24, justifyContent: 'center', gap: 14 },
  logo: { width: 120, height: 120, alignSelf: 'center' },
  title: { color: C.cream, fontSize: 24, fontWeight: '800', textAlign: 'center' },
  lead: { color: '#bfd8d5', fontSize: 16, lineHeight: 24, textAlign: 'center', writingDirection: 'rtl' },
  or: { color: '#9fb6bb', fontSize: 14, textAlign: 'center', marginTop: 10 },
  input: {
    borderWidth: 1, borderColor: '#2d5563', backgroundColor: C.navy, color: C.cream, borderRadius: 14,
    paddingHorizontal: 16, paddingVertical: 12, fontSize: 18, textAlign: 'left',
  },
  btn: { borderRadius: 16, paddingVertical: 14, paddingHorizontal: 18, alignItems: 'center' },
  btnPrimary: { backgroundColor: C.orange },
  btnPrimaryText: { color: C.night, fontSize: 18, fontWeight: '800' },
  btnGhost: { borderWidth: 1, borderColor: C.teal },
  btnGhostText: { color: C.teal, fontSize: 17, fontWeight: '700' },
  error: { color: C.red, fontSize: 15, lineHeight: 22, textAlign: 'center', writingDirection: 'rtl' },
  note: { color: '#6f8b93', fontSize: 12, textAlign: 'center', marginTop: 18 },
  scanFrame: {
    position: 'absolute', top: '30%', alignSelf: 'center', width: 240, height: 240,
    borderWidth: 4, borderColor: C.orange, borderRadius: 24,
  },
  scanCancel: { position: 'absolute', bottom: 48, alignSelf: 'center', backgroundColor: 'rgba(9,26,34,0.8)', width: 160 },
});
