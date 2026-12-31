import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  TextInput,
  Modal,
  Switch,
  Platform,
  KeyboardAvoidingView,
  Animated,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { AudioModule, RecordingPresets, setAudioModeAsync, requestRecordingPermissionsAsync, createAudioPlayer } from "expo-audio";
import AsyncStorage from "@react-native-async-storage/async-storage";
import DateTimePicker from "@react-native-community/datetimepicker";
import {
  scheduleVoiceNoteNotification,
  cancelReminderNotification,
  requestNotificationPermissions,
} from "@/utils/notifications";
import { useDatabase } from "@/hooks/useDatabase";
import * as Haptics from "expo-haptics";
import {
  ChevronLeft, Mic, Square, Play, Pause, Bell, Trash2, X,
  Pencil, Calendar, Clock, Check, Save, Volume2, Plus,
} from "lucide-react-native";

interface VoiceNote {
  id: string;
  uri: string;
  title: string;
  duration: number; // seconds
  createdAt: string;
  reminderDate?: string;
  reminderNotificationId?: string;
  tamilReminderEnabled?: boolean;
  tamilMessage?: string;
}

const STORAGE_KEY = "@tracksy_voice_notes";

export default function VoiceNotesScreen() {
  const router = useRouter();
  const { Colors } = useDatabase();
  const [voiceNotes, setVoiceNotes] = useState<VoiceNote[]>([]);
  const [recording, setRecording] = useState<any | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const soundRef = useRef<any | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Reminder Modal state
  const [isReminderModalVisible, setIsReminderModalVisible] = useState(false);
  const [reminderNote, setReminderNote] = useState<VoiceNote | null>(null);
  const [noteTitle, setNoteTitle] = useState("");
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderTime, setReminderTime] = useState(new Date());
  const [tamilEnabled, setTamilEnabled] = useState(false);
  const [tamilMessage, setTamilMessage] = useState("");
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [isSavingReminder, setIsSavingReminder] = useState(false);

  useEffect(() => {
    loadNotes();
    return () => {
      if (soundRef.current) { try { soundRef.current.remove(); } catch {} }
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isRecording) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.18, duration: 750, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 750, useNativeDriver: true }),
        ])
      ).start();
    } else {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(1);
    }
  }, [isRecording]);

  const loadNotes = async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) setVoiceNotes(JSON.parse(raw));
    } catch {}
  };

  const saveNotes = async (updated: VoiceNote[]) => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    setVoiceNotes(updated);
  };

  const startRecording = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Permission required", "Microphone access is needed to record.");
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
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      Alert.alert("Error", "Could not start recording.");
    }
  };

  const stopRecording = async () => {
    if (!recording) return;
    if (timerRef.current) clearInterval(timerRef.current);
    setIsRecording(false);
    try {
      await recording.stop();
      const uri = recording.uri;
      setRecording(null);
      if (!uri) return;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const newNote: VoiceNote = {
        id: Date.now().toString(),
        uri,
        title: `Recording ${voiceNotes.length + 1}`,
        duration: recordingSeconds,
        createdAt: new Date().toISOString(),
      };
      await saveNotes([newNote, ...voiceNotes]);
    } catch (err) {
      Alert.alert("Error", "Could not save recording.");
    }
  };

  const playNote = async (note: VoiceNote) => {
    try {
      if (soundRef.current) {
        try { soundRef.current.remove(); } catch {}
        soundRef.current = null;
      }
      if (playingId === note.id) {
        setPlayingId(null);
        return;
      }
      const player = createAudioPlayer({ uri: note.uri });
      soundRef.current = player;
      setPlayingId(note.id);
      player.play();
      const sub = player.addListener("playbackStatusUpdate", (status: any) => {
        if (status.isLoaded && status.didJustFinish) {
          setPlayingId(null);
          try { sub.remove(); } catch {}
        }
      });
    } catch {
      Alert.alert("Error", "Could not play recording.");
    }
  };

  const handleDelete = (id: string) => {
    Alert.alert("Delete Recording", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          // Cancel any scheduled reminder for this note
          await cancelReminderNotification(id);
          const updated = voiceNotes.filter((n) => n.id !== id);
          await saveNotes(updated);
          if (playingId === id && soundRef.current) {
            try { soundRef.current.remove(); } catch {}
            setPlayingId(null);
          }
        },
      },
    ]);
  };

  const openReminderModal = (note: VoiceNote) => {
    setReminderNote(note);
    setNoteTitle(note.title);
    setReminderEnabled(!!note.reminderDate);
    setReminderTime(note.reminderDate ? new Date(note.reminderDate) : new Date(Date.now() + 3600000));
    setTamilEnabled(!!note.tamilReminderEnabled);
    setTamilMessage(note.tamilMessage || "");
    setShowDatePicker(false);
    setShowTimePicker(false);
    setIsReminderModalVisible(true);
  };

  const handleSaveReminder = async () => {
    if (!reminderNote || isSavingReminder) return;
    setIsSavingReminder(true);
    try {
      if (reminderEnabled) {
        if (reminderTime.getTime() <= Date.now() + 1000) {
          Alert.alert("Invalid time", "Please choose a future date and time for the reminder.");
          return;
        }
        const ok = await requestNotificationPermissions();
        if (!ok) {
          Alert.alert("Notifications off", "Allow notification permission to get the voice note reminder.");
          return;
        }
      }

      // Cancel old reminder for this note (identifier is vn_<id>)
      if (reminderNote.reminderDate || reminderNote.reminderNotificationId) {
        await cancelReminderNotification(reminderNote.id);
      }

      let updatedNotificationId: string | undefined;
      if (reminderEnabled) {
        const scheduled = await scheduleVoiceNoteNotification(
          reminderNote.id,
          noteTitle.trim() || reminderNote.title,
          reminderTime,
          tamilEnabled,
          tamilMessage
        );
        if (!scheduled) {
          Alert.alert("Reminder not set", "Could not schedule the reminder. Try a later time.");
          return;
        }
        updatedNotificationId = "vn_" + reminderNote.id;
      }

      const updatedNotes = voiceNotes.map((n) => {
        if (n.id !== reminderNote.id) return n;
        return {
          ...n,
          title: noteTitle.trim() || n.title,
          reminderDate: reminderEnabled ? reminderTime.toISOString() : undefined,
          reminderNotificationId: updatedNotificationId,
          tamilReminderEnabled: reminderEnabled ? tamilEnabled : undefined,
          tamilMessage: reminderEnabled && tamilEnabled ? tamilMessage : undefined,
        };
      });

      await saveNotes(updatedNotes);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setIsReminderModalVisible(false);
      setReminderNote(null);
    } finally {
      setIsSavingReminder(false);
    }
  };

  const formatDuration = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${String(sec).padStart(2, "0")}`;
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  const formatReminderDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) +
      " · " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  const reminderCount = voiceNotes.filter((n) => n.reminderDate).length;

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      {/* ── HEADER ── */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.headerBtn}>
          <ChevronLeft size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={{ alignItems: "center" }}>
          <Text style={styles.headerTitle}>Voice Notes</Text>
          <Text style={styles.headerSub}>{voiceNotes.length} notes · {reminderCount} reminders</Text>
        </View>
        <View style={styles.headerBtn}>
          <Mic size={20} color={Colors.primary} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* ── RECORD HERO CARD ── */}
        <View style={styles.recordCard}>
          <View style={styles.recordLeft}>
            <Text style={styles.recordLabel}>{isRecording ? "RECORDING" : "VOICE MEMO"}</Text>
            <Text style={styles.recordTitle}>
              {isRecording ? formatDuration(recordingSeconds) : "Tap to Record"}
            </Text>
            <Text style={styles.recordSub}>
              {isRecording ? "Tap stop to save this voice note" : "Capture a thought or reminder in your voice"}
            </Text>
            {isRecording && (
              <View style={styles.liveChip}>
                <View style={styles.liveDot} />
                <Text style={styles.liveChipTxt}>LIVE</Text>
              </View>
            )}
          </View>
          <View style={styles.recordBtnWrap}>
            {isRecording && (
              <Animated.View
                style={[
                  styles.recordPulse,
                  { borderColor: "#EF4444", transform: [{ scale: pulseAnim }] },
                ]}
              />
            )}
            <TouchableOpacity
              style={[
                styles.recordButton,
                { backgroundColor: isRecording ? "#EF4444" : Colors.primary, shadowColor: isRecording ? "#EF4444" : Colors.primary },
              ]}
              onPress={isRecording ? stopRecording : startRecording}
              activeOpacity={0.85}
            >
              {isRecording ? <Square size={24} color="#FFF" fill="#FFF" /> : <Mic size={28} color="#FFF" />}
            </TouchableOpacity>
          </View>
        </View>

        {/* ── NOTES LIST ── */}
        {voiceNotes.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Volume2 size={30} color={Colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>No recordings yet</Text>
            <Text style={styles.emptySubtitle}>Tap the mic button above to record your first voice note.</Text>
          </View>
        ) : (
          voiceNotes.map((note) => {
            const isPlaying = playingId === note.id;
            return (
              <View key={note.id} style={styles.noteCard}>
                <TouchableOpacity
                  style={[styles.playBtn, { backgroundColor: isPlaying ? Colors.primary : Colors.primary + "28" }]}
                  onPress={() => playNote(note)}
                  activeOpacity={0.8}
                >
                  {isPlaying
                    ? <Pause size={18} color="#FFF" fill="#FFF" />
                    : <Play size={18} color={Colors.primary} fill={Colors.primary} />}
                </TouchableOpacity>

                <View style={styles.noteInfo}>
                  <Text style={styles.noteTitle} numberOfLines={1}>{note.title}</Text>
                  <Text style={styles.noteMeta}>{formatDate(note.createdAt)} · {formatDuration(note.duration)}</Text>

                  {note.reminderDate ? (
                    <View style={[styles.reminderChip, { backgroundColor: Colors.primary + "22" }]}>
                      <Bell size={10} color={Colors.primary} />
                      <Text style={[styles.reminderChipTxt, { color: Colors.primary }]} numberOfLines={1}>
                        {formatReminderDate(note.reminderDate)}{note.tamilReminderEnabled ? " · Tamil" : ""}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.waveform}>
                    {Array.from({ length: 20 }).map((_, i) => (
                      <View
                        key={i}
                        style={[
                          styles.wavebar,
                          {
                            height: 4 + Math.abs(Math.sin(i * 0.9)) * 16,
                            backgroundColor: isPlaying ? Colors.primary : Colors.primary + "45",
                          },
                        ]}
                      />
                    ))}
                  </View>
                </View>

                <View style={styles.noteActions}>
                  <TouchableOpacity
                    onPress={() => openReminderModal(note)}
                    style={[styles.actionBtn, note.reminderDate && { backgroundColor: Colors.primary + "28" }]}
                  >
                    <Bell size={16} color={note.reminderDate ? Colors.primary : "rgba(255,255,255,0.7)"} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDelete(note.id)}
                    style={[styles.actionBtn, { backgroundColor: "rgba(239,68,68,0.16)" }]}
                  >
                    <Trash2 size={16} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
        <View style={{ height: 60 }} />
      </ScrollView>

      {/* ── REMINDER MODAL ── */}
      <Modal visible={isReminderModalVisible} animationType="slide" transparent={false}>
        <SafeAreaView style={styles.modalContainer} edges={["top", "bottom"]}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
            <ScrollView
              contentContainerStyle={styles.modalContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Header */}
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderLeft}>
                  <View style={[styles.modalIcon, { backgroundColor: Colors.primary + "25" }]}>
                    <Bell size={18} color={Colors.primary} />
                  </View>
                  <Text style={styles.modalTitle}>Voice Note Reminder</Text>
                </View>
                <TouchableOpacity onPress={() => setIsReminderModalVisible(false)} style={styles.modalClose}>
                  <X size={16} color="#FFF" />
                </TouchableOpacity>
              </View>

              {/* Rename */}
              <View style={styles.labelRow}>
                <Pencil size={13} color="rgba(255,255,255,0.65)" />
                <Text style={styles.formLabel}>Rename note</Text>
              </View>
              <View style={[styles.inputContainer, { borderColor: Colors.primary }]}>
                <TextInput
                  style={styles.formInputFlat}
                  placeholder="Rename recording..."
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  value={noteTitle}
                  onChangeText={setNoteTitle}
                />
              </View>

              {/* Reminder toggle */}
              <View style={styles.switchCard}>
                <View style={[styles.switchIconBox, { backgroundColor: reminderEnabled ? Colors.primary + "25" : "rgba(255,255,255,0.08)" }]}>
                  <Bell size={17} color={reminderEnabled ? Colors.primary : "rgba(255,255,255,0.7)"} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchLabel}>Set Reminder Alert</Text>
                  <Text style={styles.switchSubLabel}>Get a notification for this note</Text>
                </View>
                <Switch
                  value={reminderEnabled}
                  onValueChange={setReminderEnabled}
                  trackColor={{ false: "#4B4B55", true: Colors.primary }}
                  thumbColor={reminderEnabled ? "#FFF" : "#F4F4F5"}
                />
              </View>

              {reminderEnabled && (
                <>
                  <View style={[styles.labelRow, { marginTop: 18 }]}>
                    <Calendar size={13} color="rgba(255,255,255,0.65)" />
                    <Text style={styles.formLabel}>Alert date & time</Text>
                  </View>
                  <View style={styles.dateRow}>
                    <TouchableOpacity style={styles.datePill} onPress={() => setShowDatePicker(true)}>
                      <Calendar size={15} color={Colors.primary} />
                      <Text style={styles.datePillText}>{reminderTime.toLocaleDateString()}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.datePill} onPress={() => setShowTimePicker(true)}>
                      <Clock size={15} color={Colors.primary} />
                      <Text style={styles.datePillText}>
                        {reminderTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.helperTxt}>
                    Reminder time: {formatReminderDate(reminderTime.toISOString())}
                  </Text>

                  {showDatePicker && (
                    <DateTimePicker
                      value={reminderTime}
                      mode="date"
                      display={Platform.OS === "ios" ? "inline" : "default"}
                      onChange={(_, d) => {
                        setShowDatePicker(false);
                        if (d) {
                          const next = new Date(reminderTime);
                          next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
                          setReminderTime(next);
                        }
                      }}
                    />
                  )}
                  {showTimePicker && (
                    <DateTimePicker
                      value={reminderTime}
                      mode="time"
                      display={Platform.OS === "ios" ? "inline" : "default"}
                      onChange={(_, d) => {
                        setShowTimePicker(false);
                        if (d) {
                          const next = new Date(reminderTime);
                          next.setHours(d.getHours(), d.getMinutes(), 0, 0);
                          setReminderTime(next);
                        }
                      }}
                    />
                  )}

                  {/* Tamil toggle */}
                  <View style={[styles.switchCard, { marginTop: 16 }]}>
                    <View style={[styles.switchIconBox, { backgroundColor: tamilEnabled ? Colors.primary + "25" : "rgba(255,255,255,0.08)" }]}>
                      <Text style={{ fontSize: 13, fontWeight: "900", color: tamilEnabled ? Colors.primary : "rgba(255,255,255,0.7)" }}>த</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.switchLabel}>தமிழ் நினைவூட்டல்</Text>
                      <Text style={styles.switchSubLabel}>Tamil notification message</Text>
                    </View>
                    <Switch
                      value={tamilEnabled}
                      onValueChange={setTamilEnabled}
                      trackColor={{ false: "#4B4B55", true: Colors.primary }}
                      thumbColor={tamilEnabled ? "#FFF" : "#F4F4F5"}
                    />
                  </View>

                  {tamilEnabled && (
                    <View style={{ marginTop: 14 }}>
                      <View style={styles.labelRow}>
                        <Pencil size={13} color="rgba(255,255,255,0.65)" />
                        <Text style={styles.formLabel}>தமிழ் செய்தி (custom message)</Text>
                      </View>
                      <View style={styles.inputContainer}>
                        <TextInput
                          style={styles.formInputFlat}
                          placeholder="தமிழ் செய்தி எழுதவும்..."
                          placeholderTextColor="rgba(255,255,255,0.35)"
                          value={tamilMessage}
                          onChangeText={setTamilMessage}
                        />
                      </View>

                      <Text style={styles.templateLabel}>Quick picks</Text>
                      <View style={styles.templateRow}>
                        {[
                          "இதை முக்கியமாகக் கேட்கவும்",
                          "இன்றைய குரல் குறிப்பு நினைவூட்டல்",
                          "சேமித்த குரல் குறிப்பை கேட்கவும்",
                        ].map((temp) => (
                          <TouchableOpacity
                            key={temp}
                            style={[
                              styles.templateChip,
                              tamilMessage === temp && {
                                borderColor: Colors.primary,
                                backgroundColor: Colors.primary + "25",
                              },
                            ]}
                            onPress={() => setTamilMessage(temp)}
                          >
                            <Text style={[styles.templateText, tamilMessage === temp && { color: Colors.primary }]}>
                              {temp}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  )}
                </>
              )}

              {/* Save */}
              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  { backgroundColor: Colors.primary, shadowColor: Colors.primary },
                  isSavingReminder && { opacity: 0.6 },
                ]}
                onPress={handleSaveReminder}
                disabled={isSavingReminder}
                activeOpacity={0.85}
              >
                <Save size={18} color="#FFF" />
                <Text style={styles.saveBtnText}>{isSavingReminder ? "Saving…" : "Save Changes"}</Text>
              </TouchableOpacity>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#34343B" },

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
  headerSub: { fontSize: 11, color: "rgba(255,255,255,0.5)", fontWeight: "600", marginTop: 2 },

  scrollContent: { paddingHorizontal: 20, paddingTop: 6 },

  // Record hero card
  recordCard: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    backgroundColor: "#2A2A32", borderRadius: 24, padding: 18, marginBottom: 18,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
  },
  recordLeft: { flex: 1, paddingRight: 12 },
  recordLabel: { fontSize: 10, fontWeight: "800", color: "rgba(255,255,255,0.5)", letterSpacing: 1.5, marginBottom: 4 },
  recordTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", letterSpacing: -0.4 },
  recordSub: { fontSize: 12, color: "rgba(255,255,255,0.55)", fontWeight: "500", marginTop: 4, lineHeight: 17 },
  liveChip: {
    flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start",
    backgroundColor: "rgba(239,68,68,0.18)", paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 10, marginTop: 10,
  },
  liveDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: "#EF4444" },
  liveChipTxt: { fontSize: 9, fontWeight: "900", color: "#EF4444", letterSpacing: 1 },
  recordBtnWrap: { width: 84, height: 84, alignItems: "center", justifyContent: "center" },
  recordPulse: {
    position: "absolute", width: 84, height: 84, borderRadius: 42,
    borderWidth: 2, opacity: 0.5,
  },
  recordButton: {
    width: 70, height: 70, borderRadius: 35,
    alignItems: "center", justifyContent: "center",
    shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35,
    shadowRadius: 12, elevation: 8,
  },

  // Note cards
  noteCard: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#2A2A32", borderRadius: 20, padding: 14, marginBottom: 12,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", gap: 12,
  },
  playBtn: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  noteInfo: { flex: 1 },
  noteTitle: { fontSize: 15, fontWeight: "800", color: "#FFFFFF", marginBottom: 3 },
  noteMeta: { fontSize: 11, color: "rgba(255,255,255,0.5)", marginBottom: 8, fontWeight: "600" },
  reminderChip: {
    flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start",
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, marginBottom: 8, maxWidth: "100%",
  },
  reminderChipTxt: { fontSize: 10, fontWeight: "700", flexShrink: 1 },
  waveform: { flexDirection: "row", alignItems: "center", gap: 2, height: 22 },
  wavebar: { width: 3, borderRadius: 2 },
  noteActions: { gap: 8 },
  actionBtn: {
    width: 34, height: 34, borderRadius: 17,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
  },

  // Empty state
  emptyState: { alignItems: "center", marginTop: 40, paddingHorizontal: 20 },
  emptyIcon: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center", justifyContent: "center", marginBottom: 16,
  },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: "#FFFFFF", marginBottom: 6 },
  emptySubtitle: { fontSize: 13, color: "rgba(255,255,255,0.55)", textAlign: "center", lineHeight: 19 },

  // Reminder modal (dark app UI)
  modalContainer: { flex: 1, backgroundColor: "#34343B" },
  modalContent: { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 34 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 20 },
  modalHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  modalIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  modalTitle: { fontSize: 19, fontWeight: "800", color: "#FFFFFF" },
  modalClose: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center", justifyContent: "center",
  },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  formLabel: { fontSize: 13, fontWeight: "700", color: "rgba(255,255,255,0.65)" },
  inputContainer: {
    borderWidth: 1.5, borderColor: "rgba(255,255,255,0.12)",
    borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12,
    backgroundColor: "#2A2A32", marginBottom: 16,
  },
  formInputFlat: { fontSize: 15, color: "#FFFFFF", fontWeight: "600" },
  switchCard: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: "#2A2A32", borderRadius: 16, padding: 12,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
  },
  switchIconBox: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  switchLabel: { fontSize: 14, fontWeight: "700", color: "#FFFFFF" },
  switchSubLabel: { fontSize: 11, color: "rgba(255,255,255,0.5)", fontWeight: "500", marginTop: 2 },
  dateRow: { flexDirection: "row", gap: 10, marginBottom: 10 },
  datePill: {
    flex: 1, flexDirection: "row", gap: 8,
    backgroundColor: "#2A2A32", borderRadius: 14, paddingVertical: 12,
    alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
  },
  datePillText: { fontSize: 13, fontWeight: "700", color: "#FFFFFF" },
  helperTxt: { fontSize: 11, color: "rgba(255,255,255,0.45)", fontWeight: "600", marginBottom: 8 },
  templateLabel: { fontSize: 11, fontWeight: "700", color: "rgba(255,255,255,0.45)", marginBottom: 8 },
  templateRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  templateChip: {
    backgroundColor: "#2A2A32", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12,
  },
  templateText: { fontSize: 11, fontWeight: "700", color: "rgba(255,255,255,0.65)" },
  saveBtn: {
    flexDirection: "row", gap: 8,
    paddingVertical: 16, borderRadius: 18, alignItems: "center", justifyContent: "center",
    shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3,
    shadowRadius: 12, elevation: 5, marginTop: 18,
  },
  saveBtnText: { color: "#FFF", fontSize: 16, fontWeight: "800" },
});
