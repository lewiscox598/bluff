// The phone app (task P4-14): sign in, the notice, then listen by microphone with each note as a card.
// No purchase screen and no buy links (docs/STORE_PAYMENT_RULES.md: Lewis has not decided yet). The logic is in
// src/, tested in Node; this file is the screens and the joins to Expo's audio.
import { setAudioModeAsync, requestRecordingPermissionsAsync, useAudioStream } from 'expo-audio';
import type { AudioStreamBuffer } from 'expo-audio';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DELETE_ACCOUNT } from './src/account.ts';
import { API_URL } from './src/auth-config.ts';
import { type Card, MADE_BY_AI, TRANSCRIPT_NOTE } from './src/cards.ts';
import { NOTICE, PHONE_CONSENT_VERSION } from './src/consent.ts';
import { type Socket, type Status, connect } from './src/connection.ts';
import { needsRenewal } from './src/credentials.ts';
import { Downsampler, monoFromBuffer } from './src/pcm.ts';
import type { Tokens } from './src/pkce.ts';
import { renew, signIn, signOut } from './src/sign-in.ts';

type Screen = 'starting' | 'signed-out' | 'notice' | 'ready' | 'listening';

export default function App() {
  const [screen, setScreen] = useState<Screen>('starting');
  const [tokens, setTokens] = useState<Tokens | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const connection = useRef<ReturnType<typeof connect> | null>(null);
  const downsampler = useRef<Downsampler | null>(null);

  const onBuffer = useCallback((buffer: AudioStreamBuffer) => {
    if (!downsampler.current) downsampler.current = new Downsampler(Math.round(buffer.sampleRate), (frame) => connection.current?.sendFrame(frame));
    downsampler.current.push(monoFromBuffer(buffer.data, buffer.channels, 'float32'));
  }, []);
  const { stream } = useAudioStream({ sampleRate: 48000, channels: 1, encoding: 'float32', onBuffer });

  // On opening: a kept sign-in is renewed quietly; otherwise the sign-in screen.
  useEffect(() => {
    renew().then((t) => { setTokens(t); setScreen(t ? 'ready' : 'signed-out'); });
  }, []);

  // Renew the access token before it runs out, and hand the new one to an open connection.
  useEffect(() => {
    if (!tokens) return undefined;
    const wait = Math.max(0, tokens.expiresAt - 5 * 60_000 - Date.now());
    const timer = setTimeout(async () => {
      const fresh = await renew();
      if (fresh) { setTokens(fresh); connection.current?.renew(fresh.accessToken); }
    }, wait);
    return () => clearTimeout(timer);
  }, [tokens]);

  const stopListening = useCallback(() => {
    stream.stop();
    downsampler.current = null;
    connection.current?.stop();
    connection.current = null;
  }, [stream]);

  async function startListening(acceptedNow: string | null) {
    setMessage(null);
    let current = tokens;
    if (!current || needsRenewal(current.expiresAt)) current = await renew();
    if (!current) { setTokens(null); setScreen('signed-out'); return; }
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) { setMessage('Bluff needs the microphone to listen. You can allow it in Settings.'); return; }
    // iOS: playAndRecord, mixing with other apps' sound, kept going in the background (the audio background
    // mode is in app.json); Android: the microphone foreground service, also from app.json.
    await setAudioModeAsync({ allowsRecording: true, interruptionMode: 'mixWithOthers', playsInSilentMode: true, allowsBackgroundRecording: true });
    setCards([]);
    connection.current = connect({
      open: () => new WebSocket(API_URL) as unknown as Socket,
      accessToken: current.accessToken,
      acceptedNow,
      onCards: (update) => setCards(update),
      onStatus: (status: Status) => {
        if (status.kind === 'listening') { setScreen('listening'); stream.start().catch(() => { setMessage('Bluff could not start the microphone.'); stopListening(); }); }
        if (status.kind === 'consent-needed') { stopListening(); setScreen('notice'); }
        if (status.kind === 'ended') { stream.stop(); downsampler.current = null; connection.current = null; setScreen('ready'); if (status.code !== 1000) setMessage(status.message); }
      },
    });
  }

  async function onSignIn() {
    setMessage(null);
    try {
      const t = await signIn();
      if (t) { setTokens(t); setScreen('ready'); }
    } catch {
      setMessage('Bluff could not sign you in. Please try again.');
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar style="auto" />
      <Text style={styles.brand}>Bluff</Text>
      {message && <Text style={styles.problem} accessibilityRole="alert">{message}</Text>}

      {screen === 'starting' && <Text style={styles.muted}>Starting…</Text>}

      {screen === 'signed-out' && (
        <View style={styles.block}>
          <Text style={styles.lead}>Bluff writes a short note beside any step in an argument that may be weak. It doesn’t check facts or detect lies.</Text>
          <Button label="Sign in with your Bluff account" onPress={onSignIn} />
        </View>
      )}

      {screen === 'notice' && (
        <ScrollView style={styles.block}>
          {/* DRAFT WORDING for Lewis and the solicitor (PHONE_CONSENT_VERSION). */}
          <Text style={styles.title}>{NOTICE.title}</Text>
          {NOTICE.paragraphs.map((p) => <Text key={p} style={styles.body}>{p}</Text>)}
          <Button label={NOTICE.button} onPress={() => startListening(PHONE_CONSENT_VERSION)} />
        </ScrollView>
      )}

      {screen === 'ready' && (
        <View style={styles.block}>
          <Text style={styles.lead}>Play the speech near your phone, such as a TV or radio, then start. Not for live calls or meetings.</Text>
          <Button label="Start listening" onPress={() => startListening(null)} />
          <Button quiet label="Sign out" onPress={async () => { await signOut(); setTokens(null); setScreen('signed-out'); }} />
          {/* Task P4-17: Play's in-app path to deleting the account, the website's delete-only page. */}
          <Button quiet label={DELETE_ACCOUNT.label} onPress={() => { WebBrowser.openBrowserAsync(DELETE_ACCOUNT.url).catch(() => setMessage('Bluff could not open the page. Please try again.')); }} />
        </View>
      )}

      {screen === 'listening' && (
        <View style={styles.flex}>
          <Text style={styles.title}>Listening to the microphone</Text>
          <Button label="Stop" onPress={stopListening} />
          <Text style={styles.muted}>{MADE_BY_AI}</Text>
          <FlatList
            data={cards}
            keyExtractor={(c) => String(c.id)}
            ListEmptyComponent={<Text style={styles.muted}>No notes yet. Possible weak steps appear here, newest first.</Text>}
            renderItem={({ item }) => (
              <View style={[styles.card, item.lower && styles.cardLower]}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.quote}>“{item.quote}”</Text>
                <Text style={styles.small}>{TRANSCRIPT_NOTE}</Text>
                {item.reason ? <Text style={styles.body}>{item.reason}</Text> : null}
                <Text style={styles.small}>{item.sure}{item.when ? `   ${item.when}` : ''}</Text>
              </View>
            )}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

function Button({ label, onPress, quiet = false }: { label: string; onPress: () => void; quiet?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.button, quiet && styles.buttonQuiet, pressed && styles.pressed]}>
      <Text style={[styles.buttonText, quiet && styles.buttonTextQuiet]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#fff', paddingHorizontal: 16 },
  flex: { flex: 1 },
  brand: { fontSize: 22, fontWeight: '700', marginTop: 16, marginBottom: 12 },
  block: { gap: 12 },
  lead: { fontSize: 17, lineHeight: 24 },
  title: { fontSize: 19, fontWeight: '600', marginVertical: 8 },
  body: { fontSize: 15, lineHeight: 22, marginBottom: 8 },
  muted: { fontSize: 14, color: '#555', marginVertical: 8 },
  small: { fontSize: 13, color: '#555', marginTop: 4 },
  problem: { fontSize: 15, color: '#8a1c1c', marginBottom: 12 },
  button: { backgroundColor: '#111', borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginVertical: 6 },
  buttonQuiet: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#bbb' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  buttonTextQuiet: { color: '#111' },
  pressed: { opacity: 0.7 },
  card: { borderWidth: 1, borderColor: '#ddd', borderRadius: 12, padding: 14, marginVertical: 6 },
  cardLower: { borderStyle: 'dashed' },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  quote: { fontSize: 15, fontStyle: 'italic', marginTop: 6 },
});
