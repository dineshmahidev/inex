import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  Animated,
  Modal,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useDatabase } from "@/hooks/useDatabase";
import { AudioModule, RecordingPresets, setAudioModeAsync, requestRecordingPermissionsAsync, createAudioPlayer } from "expo-audio";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import {
  ChevronLeft, Sparkles, Pencil, Mic, Play, Pause, Trash2, X,
  Check, Send, Heart, Star, BookOpen, Square, Clock,
} from "lucide-react-native";

const STORAGE_KEY = "@tracksy_manifestations";

interface Manifestation {
  id: string;
  type: "text" | "voice";
  content?: string;
  uri?: string;
  duration?: number;
  createdAt: string;
}

const INSIGHTS = [
  { quote: "What you speak and write is what you attract into your life.", Icon: Sparkles },
  { quote: "Write in the present tense, as if it is already yours.", Icon: Pencil },
  { quote: "Speak with full conviction. Let the universe hear your power.", Icon: Mic },
  { quote: "Gratitude accelerates the manifestation of your dreams.", Icon: Heart },
];

const PROMPTS = [
  "I am so grateful now that...",
  "I attract abundance because...",
  "The universe supports my dreams...",
  "Everything aligns for my highest good...",
];

export default function ManifestationScreen() {
  const router = useRouter();
  const { Colors } = useDatabase();
  const [manifestations, setManifestations] = useState<Manifestation[]>([]);
  const [insightIndex, setInsightIndex] = useState(0);
  const [showWriteModal, setShowWriteModal] = useState(false);
  const [showVoiceModal, setShowVoiceModal] = useState(false);
  const [textInput, setTextInput] = useState("");

  const [recording, setRecording] = useState<any | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [playingId, setPlayingId] = useState<string | null>(null);

  // Release success overlay
  const [releasedVisible, setReleasedVisible] = useState(false);
  const [releasedType, setReleasedType] = useState<"text" | "voice">("text");

  const soundRef = useRef<any | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const breatheAnim = useRef(new Animated.Value(1)).current;
  const insightAnim = useRef(new Animated.Value(1)).current;
  const releaseAnim = useRef(new Animated.Value(0.7)).current;

  useEffect(() => {
    loadManifestations();

    // Breathing portal animation
    Animated.loop(
      Animated.sequence([
        Animated.timing(breatheAnim, { toValue: 1.08, duration: 2200, useNativeDriver: true }),
        Animated.timing(breatheAnim, { toValue: 1, duration: 2200, useNativeDriver: true }),
      ])
    ).start();

    const insightTimer = setInterval(() => {
      Animated.sequence([
        Animated.timing(insightAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
        Animated.timing(insightAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
      ]).start();
      setTimeout(() => setInsightIndex((prev) => (prev + 1) % INSIGHTS.length), 300);
    }, 6000);

    return () => {
      clearInterval(insightTimer);
      if (soundRef.current) { try { soundRef.current.remove(); } catch {} }
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isRecording) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.25, duration: 800, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1.0, duration: 800, useNativeDriver: true }),
        ])
      ).start();
    } else {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(1);
    }
  }, [isRecording]);

  const loadManifestations = async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) setManifestations(JSON.parse(raw));
    } catch {}
  };

  const saveManifestations = async (updated: Manifestation[]) => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    setManifestations(updated);
  };

  const showReleased = (type: "text" | "voice") => {
    setReleasedType(type);
    setReleasedVisible(true);
    releaseAnim.setValue(0.7);
    Animated.spring(releaseAnim, { toValue: 1, useNativeDriver: true, friction: 6, tension: 50 }).start();
  };

  const handleTextSubmit = async () => {
    if (!textInput.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const newM: Manifestation = {
      id: Date.now().toString(),
      type: "text",
      content: textInput.trim(),
      createdAt: new Date().toISOString(),
    };
    await saveManifestations([newM, ...manifestations]);
    setTextInput("");
    setShowWriteModal(false);
    showReleased("text");
  };

  const startRecording = async () => {
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission needed", "We need microphone access.");
        return;
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      const rec = new AudioModule.AudioRecorder(RecordingPresets.HIGH_QUALITY);
      await rec.prepareToRecordAsync();
      rec.record();
      setRecording(rec);
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    } catch (err) {
      Alert.alert("Error", "Could not start recording.");
    }
  };

  const stopRecording = async () => {
    if (!recording) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    setIsRecording(false);
    try {
      await recording.stop();
      const uri = recording.uri;
      setRecording(null);
      if (!uri) return;
      const newM: Manifestation = {
        id: Date.now().toString(),
        type: "voice",
        uri,
        duration: recordingSeconds,
        createdAt: new Date().toISOString(),
      };
      await saveManifestations([newM, ...manifestations]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowVoiceModal(false);
      showReleased("voice");
    } catch (err) {}
  };

  const playVoice = async (manifest: Manifestation) => {
    if (!manifest.uri) return;
    try {
      if (soundRef.current) {
        try { soundRef.current.remove(); } catch {}
        soundRef.current = null;
      }
      if (playingId === manifest.id) { setPlayingId(null); return; }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const player = createAudioPlayer({ uri: manifest.uri });
      soundRef.current = player;
      setPlayingId(manifest.id);
      player.play();
      const sub = player.addListener("playbackStatusUpdate", (status: any) => {
        if (status.isLoaded && status.didJustFinish) { setPlayingId(null); try { sub.remove(); } catch {} }
      });
    } catch {}
  };

  const handleDelete = (id: string) => {
    Alert.alert("Remove Manifestation?", "This cannot be undone.", [
      { text: "Keep", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          const updated = manifestations.filter((m) => m.id !== id);
          await saveManifestations(updated);
          if (playingId === id && soundRef.current) {
            try { soundRef.current.remove(); } catch {}
            setPlayingId(null);
          }
        },
      },
    ]);
  };

  const formatDuration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  const textCount = manifestations.filter((m) => m.type === "text").length;
  const voiceCount = manifestations.filter((m) => m.type === "voice").length;
  const InsightIcon = INSIGHTS[insightIndex].Icon;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={["#1A1038", "#241448", "#130C28"]} style={StyleSheet.absoluteFill} />
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>

        {/* ── HEADER ── */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.headerBtn}>
            <ChevronLeft size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={{ alignItems: "center" }}>
            <Text style={styles.headerTitle}>Manifestation</Text>
            <Text style={styles.headerSub}>Talk to the Universe</Text>
          </View>
          <TouchableOpacity style={styles.headerBtn} onPress={() => setShowWriteModal(true)}>
            <Sparkles size={19} color="#C4B5FD" />
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

          {/* ── UNIVERSE PORTAL CARD ── */}
          <LinearGradient
            colors={["#3B1D7A", "#5B2BA8", "#8B3FA8"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.portalCard}
          >
            <View style={styles.portalRings}>
              <Animated.View style={[styles.orbGlow, { transform: [{ scale: breatheAnim }] }]} />
              <View style={styles.orbInner}>
                <Sparkles size={30} color="#FDE68A" />
              </View>
            </View>

            <Text style={styles.portalTitle}>The Universe is listening</Text>
            <Text style={styles.portalSub}>Your thoughts become things. Write it. Speak it. Feel it.</Text>

            <Animated.View style={[styles.insightRow, { opacity: insightAnim }]}>
              <View style={styles.insightIconBox}>
                <InsightIcon size={14} color="#FDE68A" />
              </View>
              <Text style={styles.insightQuote}>{INSIGHTS[insightIndex].quote}</Text>
            </Animated.View>
          </LinearGradient>

          {/* ── HOW IT WORKS ── */}
          <View style={styles.stepsRow}>
            {[
              { label: "Write", Icon: Pencil },
              { label: "Feel", Icon: Heart },
              { label: "Release", Icon: Send },
            ].map(({ label, Icon }, idx) => (
              <React.Fragment key={label}>
                <View style={styles.stepItem}>
                  <View style={styles.stepIconBox}>
                    <Icon size={15} color="#C4B5FD" />
                  </View>
                  <Text style={styles.stepTxt}>{label}</Text>
                </View>
                {idx < 2 && <View style={styles.stepLine} />}
              </React.Fragment>
            ))}
          </View>

          {/* ── ACTION CARDS ── */}
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.actionCard}
              onPress={() => setShowWriteModal(true)}
              activeOpacity={0.85}
            >
              <LinearGradient colors={["#4C1D95", "#7C3AED"]} style={styles.actionGradient}>
                <View style={styles.actionIconBox}>
                  <Pencil size={22} color="#FFFFFF" />
                </View>
                <Text style={styles.actionTitle}>Write</Text>
                <Text style={styles.actionSub}>Affirmation</Text>
                <Text style={styles.actionCount}>{textCount} saved</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionCard}
              onPress={() => setShowVoiceModal(true)}
              activeOpacity={0.85}
            >
              <LinearGradient colors={["#9D174D", "#DB2777"]} style={styles.actionGradient}>
                <View style={styles.actionIconBox}>
                  <Mic size={22} color="#FFFFFF" />
                </View>
                <Text style={styles.actionTitle}>Speak</Text>
                <Text style={styles.actionSub}>Voice power</Text>
                <Text style={styles.actionCount}>{voiceCount} recorded</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* ── MANIFESTATIONS ── */}
          {manifestations.length > 0 ? (
            <View>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Your Energy Log</Text>
                <View style={styles.countPill}>
                  <Star size={11} color="#FDE68A" fill="#FDE68A" />
                  <Text style={styles.countPillTxt}>{manifestations.length}</Text>
                </View>
              </View>

              {manifestations.map((m) => (
                <View key={m.id} style={styles.manifestCard}>
                  <View style={styles.manifestHeader}>
                    <View style={styles.typePill}>
                      {m.type === "text"
                        ? <Pencil size={12} color="#C4B5FD" />
                        : <Mic size={12} color="#F9A8D4" />}
                      <Text style={styles.typePillTxt}>
                        {m.type === "text" ? "Written" : "Spoken"}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => handleDelete(m.id)} style={styles.deleteBtn}>
                      <Trash2 size={15} color="#F87171" />
                    </TouchableOpacity>
                  </View>

                  {m.type === "text" ? (
                    <Text style={styles.manifestText}>“{m.content}”</Text>
                  ) : (
                    <View style={styles.audioRow}>
                      <TouchableOpacity
                        style={[styles.playBtn, playingId === m.id && { backgroundColor: Colors.primary }]}
                        onPress={() => playVoice(m)}
                        activeOpacity={0.8}
                      >
                        {playingId === m.id
                          ? <Pause size={15} color="#FFFFFF" fill="#FFFFFF" />
                          : <Play size={15} color="#C4B5FD" fill="#C4B5FD" />}
                      </TouchableOpacity>
                      <View style={styles.waveRow}>
                        {Array.from({ length: 22 }).map((_, i) => (
                          <View
                            key={i}
                            style={[
                              styles.waveBar,
                              {
                                height: 4 + Math.abs(Math.sin(i * 0.8)) * 16,
                                backgroundColor: playingId === m.id ? Colors.primary : "rgba(196,181,253,0.4)",
                              },
                            ]}
                          />
                        ))}
                      </View>
                      <Text style={styles.durationText}>{formatDuration(m.duration || 0)}</Text>
                    </View>
                  )}

                  <View style={styles.manifestFooter}>
                    <Clock size={11} color="rgba(255,255,255,0.4)" />
                    <Text style={styles.manifestDate}>{formatDate(m.createdAt)}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.emptyState}>
              <View style={styles.emptyOrb}>
                <BookOpen size={28} color="#C4B5FD" />
              </View>
              <Text style={styles.emptyTitle}>Your universe is waiting</Text>
              <Text style={styles.emptySubtitle}>
                Write or speak your first intention. The universe hears every word you release.
              </Text>
            </View>
          )}

          <View style={{ height: 80 }} />
        </ScrollView>

        {/* ── WRITE MODAL ── */}
        <Modal visible={showWriteModal} animationType="slide" transparent={false}>
          <View style={styles.modalRoot}>
            <LinearGradient colors={["#1A1038", "#241448", "#130C28"]} style={StyleSheet.absoluteFill} />
            <SafeAreaView style={styles.modalSafe} edges={["top", "bottom"]}>
              <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
                <View style={styles.modalHeader}>
                  <TouchableOpacity onPress={() => setShowWriteModal(false)} style={styles.modalClose}>
                    <X size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                  <Text style={styles.modalTitle}>Write Affirmation</Text>
                  <View style={{ width: 34 }} />
                </View>

                <View style={styles.writeBanner}>
                  <Sparkles size={15} color="#FDE68A" />
                  <Text style={styles.writeBannerTxt}>
                    Write in present tense — "I am", "I have", "I attract"
                  </Text>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.promptRow}>
                  {PROMPTS.map((p) => (
                    <TouchableOpacity
                      key={p}
                      style={styles.promptChip}
                      onPress={() => setTextInput((prev) => (prev ? `${prev}\n${p} ` : `${p} `))}
                    >
                      <Text style={styles.promptChipTxt}>{p}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <View style={styles.writeInputContainer}>
                  <TextInput
                    style={styles.writeInput}
                    placeholder={"I am so grateful now that...\nI attract abundance because..."}
                    placeholderTextColor="rgba(196,181,253,0.4)"
                    multiline
                    autoFocus
                    value={textInput}
                    onChangeText={setTextInput}
                    maxLength={600}
                    textAlignVertical="top"
                  />
                  <Text style={styles.charCount}>{textInput.length}/600</Text>
                </View>

                <View style={styles.writeActions}>
                  <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowWriteModal(false)}>
                    <Text style={styles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.submitBtn, !textInput.trim() && { opacity: 0.5 }]}
                    onPress={handleTextSubmit}
                    disabled={!textInput.trim()}
                    activeOpacity={0.85}
                  >
                    <LinearGradient
                      colors={["#7C3AED", "#A855F7", "#DB2777"]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.submitGradient}
                    >
                      <Send size={17} color="#FFF" />
                      <Text style={styles.submitBtnText}>Release to Universe</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                </View>
              </KeyboardAvoidingView>
            </SafeAreaView>
          </View>
        </Modal>

        {/* ── VOICE MODAL ── */}
        <Modal visible={showVoiceModal} animationType="slide" transparent={false}>
          <View style={styles.modalRoot}>
            <LinearGradient colors={["#1A1038", "#2A1248", "#130C28"]} style={StyleSheet.absoluteFill} />
            <SafeAreaView style={styles.modalSafe} edges={["top", "bottom"]}>
              <View style={styles.modalHeader}>
                <TouchableOpacity
                  onPress={() => { if (isRecording) stopRecording(); else setShowVoiceModal(false); }}
                  style={styles.modalClose}
                >
                  <X size={16} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.modalTitle}>Speak Manifestation</Text>
                <View style={{ width: 34 }} />
              </View>

              <View style={styles.voiceBody}>
                <View style={styles.universeRing}>
                  {isRecording && (
                    <Animated.View
                      style={[
                        styles.outerPulse,
                        { borderColor: "#F472B6", transform: [{ scale: pulseAnim }] },
                      ]}
                    />
                  )}
                  <View style={[styles.staticRing, { borderColor: "rgba(196,181,253,0.25)" }]} />
                  <TouchableOpacity
                    onPress={isRecording ? stopRecording : startRecording}
                    activeOpacity={0.85}
                    style={styles.micWrap}
                  >
                    <LinearGradient
                      colors={isRecording ? ["#EF4444", "#DC2626"] : ["#7C3AED", "#DB2777"]}
                      style={styles.micButton}
                    >
                      {isRecording
                        ? <Square size={34} color="#FFF" fill="#FFF" />
                        : <Mic size={44} color="#FFF" />}
                    </LinearGradient>
                  </TouchableOpacity>
                </View>

                <Text style={styles.voiceInstruction}>
                  {isRecording
                    ? `Recording... ${formatDuration(recordingSeconds)}`
                    : "Tap the mic and speak as if it is already yours"}
                </Text>

                {isRecording && (
                  <View style={styles.liveRow}>
                    <View style={styles.liveDot} />
                    <Text style={styles.liveTxt}>UNIVERSE IS LISTENING</Text>
                  </View>
                )}

                {!isRecording && voiceCount > 0 && (
                  <View style={styles.voiceRecentContainer}>
                    <Text style={styles.voiceRecentTitle}>Recent Recordings</Text>
                    {manifestations.filter((m) => m.type === "voice").slice(0, 3).map((m) => (
                      <TouchableOpacity
                        key={m.id}
                        style={styles.voiceRecentItem}
                        onPress={() => playVoice(m)}
                        activeOpacity={0.8}
                      >
                        <View style={[styles.smallPlayBtn, playingId === m.id && { backgroundColor: Colors.primary }]}>
                          {playingId === m.id
                            ? <Pause size={13} color="#FFF" fill="#FFF" />
                            : <Play size={13} color="#C4B5FD" fill="#C4B5FD" />}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.voiceRecentDate}>{formatDate(m.createdAt)}</Text>
                          <Text style={styles.voiceRecentDur}>{formatDuration(m.duration || 0)}</Text>
                        </View>
                        <View style={styles.miniWave}>
                          {Array.from({ length: 8 }).map((_, i) => (
                            <View
                              key={i}
                              style={[
                                styles.miniBar,
                                { height: 4 + Math.abs(Math.sin(i)) * 10, backgroundColor: "rgba(196,181,253,0.55)" },
                              ]}
                            />
                          ))}
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>

              {!isRecording && (
                <TouchableOpacity style={styles.doneBtn} onPress={() => setShowVoiceModal(false)}>
                  <Text style={styles.doneBtnText}>Done</Text>
                </TouchableOpacity>
              )}
            </SafeAreaView>
          </View>
        </Modal>

        {/* ── RELEASED SUCCESS OVERLAY ── */}
        <Modal visible={releasedVisible} transparent animationType="fade" onRequestClose={() => setReleasedVisible(false)}>
          <View style={styles.releasedOverlay}>
            <Animated.View style={[styles.releasedCard, { transform: [{ scale: releaseAnim }] }]}>
              <LinearGradient colors={["#3B1D7A", "#7C3AED", "#DB2777"]} style={styles.releasedIconBox}>
                <Sparkles size={30} color="#FDE68A" />
              </LinearGradient>
              <Text style={styles.releasedTitle}>Released to the Universe</Text>
              <Text style={styles.releasedMsg}>
                {releasedType === "text"
                  ? "Your affirmation is now part of your reality. Feel it as if it is already yours."
                  : "Your voice has been heard. The universe is aligning your intention."}
              </Text>
              <TouchableOpacity style={styles.releasedBtn} onPress={() => setReleasedVisible(false)} activeOpacity={0.85}>
                <LinearGradient colors={["#7C3AED", "#DB2777"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.releasedBtnGradient}>
                  <Check size={17} color="#FFF" />
                  <Text style={styles.releasedBtnTxt}>So it is</Text>
                </LinearGradient>
              </TouchableOpacity>
            </Animated.View>
          </View>
        </Modal>

      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#130C28" },
  container: { flex: 1 },

  // Header
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingVertical: 14,
  },
  headerBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center", justifyContent: "center",
  },
  headerTitle: { fontSize: 19, fontWeight: "900", color: "#FFFFFF", letterSpacing: -0.3 },
  headerSub: { fontSize: 11, color: "rgba(196,181,253,0.75)", fontWeight: "600", marginTop: 2 },

  scroll: { paddingHorizontal: 20, paddingTop: 6 },

  // Portal hero
  portalCard: {
    borderRadius: 28, padding: 22, alignItems: "center", marginBottom: 16,
    borderWidth: 1, borderColor: "rgba(253,230,138,0.22)",
    shadowColor: "#7C3AED", shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35, shadowRadius: 20, elevation: 8,
  },
  portalRings: { width: 92, height: 92, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  orbGlow: {
    position: "absolute", width: 92, height: 92, borderRadius: 46,
    backgroundColor: "rgba(253,230,138,0.16)",
    borderWidth: 1, borderColor: "rgba(253,230,138,0.35)",
  },
  orbInner: {
    width: 62, height: 62, borderRadius: 31,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.25)",
    alignItems: "center", justifyContent: "center",
  },
  portalTitle: { fontSize: 20, fontWeight: "900", color: "#FFFFFF", letterSpacing: -0.3, marginBottom: 4 },
  portalSub: { fontSize: 12, color: "rgba(255,255,255,0.72)", textAlign: "center", fontWeight: "500", lineHeight: 17 },
  insightRow: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "rgba(0,0,0,0.22)", borderRadius: 14,
    paddingHorizontal: 12, paddingVertical: 9, marginTop: 14, width: "100%",
  },
  insightIconBox: {
    width: 24, height: 24, borderRadius: 12,
    backgroundColor: "rgba(253,230,138,0.16)",
    alignItems: "center", justifyContent: "center",
  },
  insightQuote: { flex: 1, fontSize: 11.5, color: "#F5F3FF", fontWeight: "600", lineHeight: 16 },

  // Steps
  stepsRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    marginBottom: 16, paddingHorizontal: 6,
  },
  stepItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  stepIconBox: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: "rgba(196,181,253,0.14)",
    alignItems: "center", justifyContent: "center",
  },
  stepTxt: { fontSize: 12, fontWeight: "700", color: "rgba(255,255,255,0.75)" },
  stepLine: { flex: 1, height: 1, backgroundColor: "rgba(196,181,253,0.2)", marginHorizontal: 10 },

  // Action cards
  actionRow: { flexDirection: "row", gap: 12, marginBottom: 22 },
  actionCard: {
    flex: 1, borderRadius: 22, overflow: "hidden",
    shadowColor: "#000", shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25, shadowRadius: 12, elevation: 5,
  },
  actionGradient: { padding: 16, alignItems: "flex-start", borderRadius: 22 },
  actionIconBox: {
    width: 42, height: 42, borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center", justifyContent: "center", marginBottom: 12,
  },
  actionTitle: { fontSize: 18, fontWeight: "900", color: "#FFF" },
  actionSub: { fontSize: 11, color: "rgba(255,255,255,0.78)", fontWeight: "600", marginTop: 1 },
  actionCount: {
    fontSize: 10, color: "rgba(255,255,255,0.65)", fontWeight: "700", marginTop: 10,
    backgroundColor: "rgba(0,0,0,0.2)", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, overflow: "hidden",
  },

  // Section
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  sectionTitle: { fontSize: 16, fontWeight: "900", color: "#FFFFFF" },
  countPill: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "rgba(253,230,138,0.14)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10,
  },
  countPillTxt: { fontSize: 11, fontWeight: "800", color: "#FDE68A" },

  // Manifestation cards
  manifestCard: {
    backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 20, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: "rgba(196,181,253,0.18)",
  },
  manifestHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  typePill: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(196,181,253,0.12)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10,
  },
  typePillTxt: { fontSize: 10, fontWeight: "800", color: "#DDD6FE" },
  deleteBtn: {
    width: 30, height: 30, borderRadius: 15,
    backgroundColor: "rgba(248,113,113,0.12)",
    alignItems: "center", justifyContent: "center",
  },
  manifestText: {
    fontSize: 15, color: "#F5F3FF", lineHeight: 23, fontWeight: "600",
    fontStyle: "italic", borderLeftWidth: 2, borderLeftColor: "#A78BFA", paddingLeft: 12,
  },
  audioRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  playBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(196,181,253,0.16)",
    alignItems: "center", justifyContent: "center",
  },
  waveRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 2 },
  waveBar: { width: 3, borderRadius: 2 },
  durationText: { fontSize: 11, color: "rgba(255,255,255,0.55)", fontWeight: "700" },
  manifestFooter: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 10 },
  manifestDate: { fontSize: 10, color: "rgba(255,255,255,0.45)", fontWeight: "600" },

  // Empty state
  emptyState: { alignItems: "center", marginTop: 26, paddingHorizontal: 16 },
  emptyOrb: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: "rgba(196,181,253,0.1)",
    borderWidth: 1, borderColor: "rgba(196,181,253,0.25)",
    alignItems: "center", justifyContent: "center", marginBottom: 16,
  },
  emptyTitle: { fontSize: 18, fontWeight: "900", color: "#FFFFFF", marginBottom: 6 },
  emptySubtitle: { fontSize: 13, color: "rgba(196,181,253,0.75)", textAlign: "center", lineHeight: 19 },

  // Modals
  modalRoot: { flex: 1, backgroundColor: "#130C28" },
  modalSafe: { flex: 1 },
  modalHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingVertical: 14,
  },
  modalClose: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center", justifyContent: "center",
  },
  modalTitle: { fontSize: 17, fontWeight: "900", color: "#FFFFFF" },

  // Write modal
  writeBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    marginHorizontal: 20, marginBottom: 12,
    backgroundColor: "rgba(253,230,138,0.1)", borderRadius: 14,
    borderWidth: 1, borderColor: "rgba(253,230,138,0.2)",
    paddingHorizontal: 14, paddingVertical: 10,
  },
  writeBannerTxt: { fontSize: 12, fontWeight: "600", color: "#FDE68A", flex: 1, lineHeight: 17 },
  promptRow: { paddingHorizontal: 20, gap: 8, paddingBottom: 12 },
  promptChip: {
    backgroundColor: "rgba(196,181,253,0.1)", borderRadius: 12,
    borderWidth: 1, borderColor: "rgba(196,181,253,0.25)",
    paddingHorizontal: 12, paddingVertical: 8,
  },
  promptChipTxt: { fontSize: 11, fontWeight: "600", color: "#DDD6FE" },
  writeInputContainer: {
    flex: 1, marginHorizontal: 20,
    backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 22,
    borderWidth: 1, borderColor: "rgba(196,181,253,0.25)",
    padding: 16, marginBottom: 16,
  },
  writeInput: {
    flex: 1, fontSize: 16, color: "#F5F3FF", fontWeight: "600",
    lineHeight: 26, textAlignVertical: "top",
  },
  charCount: { fontSize: 11, color: "rgba(196,181,253,0.5)", textAlign: "right", marginTop: 8, fontWeight: "600" },
  writeActions: { flexDirection: "row", gap: 12, paddingHorizontal: 20, paddingBottom: 16 },
  cancelBtn: {
    flex: 1, paddingVertical: 16, borderRadius: 18, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
  },
  cancelBtnText: { fontSize: 15, fontWeight: "700", color: "rgba(255,255,255,0.75)" },
  submitBtn: { flex: 2, borderRadius: 18, overflow: "hidden" },
  submitGradient: {
    flexDirection: "row", gap: 8, paddingVertical: 16,
    alignItems: "center", justifyContent: "center",
  },
  submitBtnText: { fontSize: 15, fontWeight: "800", color: "#FFF" },

  // Voice modal
  voiceBody: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  universeRing: { width: 160, height: 160, alignItems: "center", justifyContent: "center", marginBottom: 26 },
  outerPulse: {
    position: "absolute", width: 150, height: 150, borderRadius: 75,
    borderWidth: 2, opacity: 0.4,
  },
  staticRing: {
    position: "absolute", width: 140, height: 140, borderRadius: 70,
    borderWidth: 1.5,
  },
  micWrap: {
    shadowColor: "#A855F7", shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5, shadowRadius: 20, elevation: 12,
    borderRadius: 55,
  },
  micButton: {
    width: 110, height: 110, borderRadius: 55,
    alignItems: "center", justifyContent: "center",
  },
  voiceInstruction: {
    fontSize: 15, color: "rgba(221,214,254,0.85)", fontWeight: "600",
    textAlign: "center", marginBottom: 14, lineHeight: 22,
  },
  liveRow: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "rgba(239,68,68,0.16)", paddingHorizontal: 14, paddingVertical: 6,
    borderRadius: 20, borderWidth: 1, borderColor: "rgba(239,68,68,0.3)",
  },
  liveDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: "#EF4444" },
  liveTxt: { color: "#FCA5A5", fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  voiceRecentContainer: { width: "100%", marginTop: 18 },
  voiceRecentTitle: { fontSize: 13, fontWeight: "800", color: "rgba(221,214,254,0.8)", marginBottom: 10 },
  voiceRecentItem: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 16, padding: 12, marginBottom: 8,
    borderWidth: 1, borderColor: "rgba(196,181,253,0.15)",
  },
  smallPlayBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: "rgba(196,181,253,0.16)",
    alignItems: "center", justifyContent: "center",
  },
  voiceRecentDate: { fontSize: 12, color: "#E9D5FF", fontWeight: "700" },
  voiceRecentDur: { fontSize: 10, color: "rgba(196,181,253,0.6)", fontWeight: "600", marginTop: 1 },
  miniWave: { flexDirection: "row", alignItems: "center", gap: 2 },
  miniBar: { width: 3, borderRadius: 2 },
  doneBtn: {
    marginHorizontal: 24, marginBottom: 16, paddingVertical: 16,
    borderRadius: 18, alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1, borderColor: "rgba(196,181,253,0.3)",
  },
  doneBtnText: { fontSize: 15, fontWeight: "800", color: "#FFFFFF" },

  // Released overlay
  releasedOverlay: {
    flex: 1, backgroundColor: "rgba(8,4,20,0.8)",
    alignItems: "center", justifyContent: "center", paddingHorizontal: 32,
  },
  releasedCard: {
    width: "100%", borderRadius: 28, padding: 26, alignItems: "center",
    backgroundColor: "#1B1238",
    borderWidth: 1, borderColor: "rgba(253,230,138,0.25)",
    shadowColor: "#7C3AED", shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.4, shadowRadius: 24, elevation: 14,
  },
  releasedIconBox: {
    width: 76, height: 76, borderRadius: 38,
    alignItems: "center", justifyContent: "center", marginBottom: 16,
  },
  releasedTitle: { fontSize: 20, fontWeight: "900", color: "#FFFFFF", textAlign: "center", marginBottom: 8 },
  releasedMsg: {
    fontSize: 13, color: "rgba(221,214,254,0.8)", textAlign: "center",
    lineHeight: 20, fontWeight: "500", marginBottom: 20,
  },
  releasedBtn: { width: "100%", borderRadius: 16, overflow: "hidden" },
  releasedBtnGradient: {
    flexDirection: "row", gap: 8, paddingVertical: 14,
    alignItems: "center", justifyContent: "center",
  },
  releasedBtnTxt: { fontSize: 15, fontWeight: "800", color: "#FFFFFF" },
});
