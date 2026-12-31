import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Modal,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
  Animated,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { useDatabase } from "@/hooks/useDatabase";

const { width } = Dimensions.get("window");
const CARD_MARGIN = 10;
const CARD_WIDTH = (width - 32 - CARD_MARGIN) / 2;

interface Note {
  id: string;
  title: string;
  body: string;
  color: string;
  createdAt: string;
}

const NOTE_COLORS = [
  "#FFF9C4", "#FCE4EC", "#E8F5E9", "#E3F2FD",
  "#F3E5F5", "#FFF3E0", "#E0F7FA", "#F1F8E9",
];

const ROTATIONS = ["-3deg", "2deg", "-1deg", "4deg", "-2deg", "3deg", "-4deg", "1deg"];

const STORAGE_KEY = "@tracksy_notes";

export default function NotesScreen() {
  const router = useRouter();
  const { Colors } = useDatabase();
  const [notes, setNotes] = useState<Note[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [editNote, setEditNote] = useState<Note | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [selectedColor, setSelectedColor] = useState(NOTE_COLORS[0]);
  const [viewNote, setViewNote] = useState<Note | null>(null);

  useEffect(() => {
    loadNotes();
  }, []);

  const loadNotes = async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) setNotes(JSON.parse(raw));
    } catch {}
  };

  const saveNotes = async (updated: Note[]) => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    setNotes(updated);
  };

  const openNew = () => {
    setEditNote(null);
    setTitle("");
    setBody("");
    setSelectedColor(NOTE_COLORS[0]);
    setModalVisible(true);
  };

  const openEdit = (note: Note) => {
    setEditNote(note);
    setTitle(note.title);
    setBody(note.body);
    setSelectedColor(note.color);
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!title.trim() && !body.trim()) return;
    let updated: Note[];
    if (editNote) {
      updated = notes.map((n) =>
        n.id === editNote.id ? { ...n, title, body, color: selectedColor } : n
      );
    } else {
      const newNote: Note = {
        id: Date.now().toString(),
        title,
        body,
        color: selectedColor,
        createdAt: new Date().toISOString(),
      };
      updated = [newNote, ...notes];
    }
    await saveNotes(updated);
    setModalVisible(false);
  };

  const handleDelete = (id: string) => {
    Alert.alert("Delete Note", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const updated = notes.filter((n) => n.id !== id);
          await saveNotes(updated);
        },
      },
    ]);
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      {/* Header */}
      <View style={styles.header}>
        {router.canGoBack() ? (
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backArrow}>‹</Text>
          </TouchableOpacity>
        ) : null}
        <Text style={styles.headerTitle}>📌 Sticky Notes</Text>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: Colors.primary }]} onPress={openNew}>
          <Text style={styles.addBtnText}>＋</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {notes.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>📌</Text>
            <Text style={styles.emptyTitle}>No sticky notes yet</Text>
            <Text style={styles.emptySubtitle}>Tap + to pin your first note</Text>
            <TouchableOpacity style={[styles.emptyButton, { backgroundColor: Colors.primary }]} onPress={openNew}>
              <Text style={styles.emptyButtonText}>Pin a Note</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.grid}>
            {notes.map((note, idx) => {
              const rotation = ROTATIONS[idx % ROTATIONS.length];
              return (
                <TouchableOpacity
                  key={note.id}
                  style={[
                    styles.noteCard,
                    { backgroundColor: note.color, transform: [{ rotate: rotation as any }] },
                  ]}
                  onPress={() => setViewNote(note)}
                  activeOpacity={0.85}
                >
                  <Text style={styles.pinIcon}>📌</Text>
                  {!!note.title && (
                    <Text style={styles.noteTitle} numberOfLines={2}>
                      {note.title}
                    </Text>
                  )}
                  {!!note.body && (
                    <Text style={styles.noteBody} numberOfLines={5}>
                      {note.body}
                    </Text>
                  )}
                  <View style={styles.noteFooter}>
                    <Text style={styles.noteDate}>{formatDate(note.createdAt)}</Text>
                    <TouchableOpacity onPress={() => handleDelete(note.id)}>
                      <Text style={styles.deleteIcon}>🗑</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Modal */}
      <Modal visible={modalVisible} animationType="fade" transparent={true}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", alignItems: "center", padding: 20 }}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={{ width: "100%" }}
          >
            <View style={{ backgroundColor: "#34343B", borderRadius: 24, padding: 20, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", shadowColor: "#000", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.35, shadowRadius: 20, elevation: 8 }}>
              <View style={styles.sheetTitleRow}>
                <Text style={styles.sheetTitle}>
                  {editNote ? "Edit Note" : "New Sticky"}
                </Text>
                <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.sheetClose}>
                  <Text style={styles.sheetCloseTxt}>✕</Text>
                </TouchableOpacity>
              </View>

              {/* Color picker */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.colorRow}>
                {NOTE_COLORS.map((c) => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setSelectedColor(c)}
                    style={[
                      styles.colorDot,
                      { backgroundColor: c },
                      selectedColor === c && styles.colorDotSelected,
                    ]}
                  />
                ))}
              </ScrollView>

              {/* Sticky preview / editor */}
              <View style={{ backgroundColor: selectedColor, borderRadius: 18, padding: 16 }}>
                <TextInput
                  style={styles.titleInput}
                  placeholder="Title"
                  placeholderTextColor="rgba(36,35,43,0.4)"
                  value={title}
                  onChangeText={setTitle}
                  maxLength={80}
                />
                <TextInput
                  style={styles.bodyInput}
                  placeholder="Write your note..."
                  placeholderTextColor="rgba(36,35,43,0.4)"
                  value={body}
                  onChangeText={setBody}
                  multiline
                  textAlignVertical="top"
                />
              </View>

              {/* Save Button */}
              <TouchableOpacity style={[styles.saveBtn, { backgroundColor: Colors.primary }]} onPress={handleSave}>
                <Text style={styles.saveBtnTxt}>
                  {editNote ? "Save Changes" : "Pin It"}
                </Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* View Note (read-only) */}
      <Modal visible={!!viewNote} animationType="fade" transparent={true}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", alignItems: "center", padding: 20 }}>
          <View style={{ width: "100%", backgroundColor: viewNote?.color || "#FFF", borderRadius: 24, padding: 20, maxHeight: "80%" }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <Text style={{ fontSize: 20, fontWeight: "800", color: "#24232B", flex: 1, marginRight: 10 }}>{viewNote?.title || "Untitled"}</Text>
              <TouchableOpacity onPress={() => setViewNote(null)} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.08)", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 14, color: "#24232B", fontWeight: "700" }}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView>
              <Text style={{ fontSize: 15, color: "#374151", lineHeight: 22 }}>{viewNote?.body}</Text>
            </ScrollView>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: Colors.primary, paddingVertical: 13, borderRadius: 14, alignItems: "center" }}
                onPress={() => { if (viewNote) { openEdit(viewNote); setViewNote(null); } }}
              >
                <Text style={{ color: "#FFF", fontWeight: "800" }}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: "#EF4444", paddingVertical: 13, borderRadius: 14, alignItems: "center" }}
                onPress={() => { if (viewNote) { handleDelete(viewNote.id); setViewNote(null); } }}
              >
                <Text style={{ color: "#FFF", fontWeight: "800" }}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#34343B" },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  backBtn: { padding: 4 },
  backArrow: { fontSize: 32, color: "#FFFFFF", lineHeight: 36 },
  headerTitle: { fontSize: 20, fontWeight: "800", color: "#FFFFFF" },
  addBtn: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: "center", justifyContent: "center",
  },
  addBtnText: { fontSize: 20, color: "#FFF", lineHeight: 24 },

  scrollContent: { paddingHorizontal: 16, paddingTop: 12 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  noteCard: {
    width: CARD_WIDTH,
    borderRadius: 4,
    padding: 14,
    paddingTop: 20,
    minHeight: 150,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 6,
    position: "relative",
  },
  pinIcon: {
    position: "absolute",
    top: -8,
    alignSelf: "center",
    fontSize: 18,
  },
  noteTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#171717",
    marginBottom: 4,
  },
  noteBody: {
    fontSize: 12,
    color: "#374151",
    lineHeight: 17,
    flex: 1,
  },
  noteFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
  },
  noteDate: { fontSize: 10, color: "#8B7355" },
  deleteIcon: { fontSize: 14 },

  emptyState: { alignItems: "center", marginTop: 100 },
  emptyEmoji: { fontSize: 60, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: "800", color: "#FFFFFF", marginBottom: 8 },
  emptySubtitle: { fontSize: 14, color: "rgba(255,255,255,0.6)", marginBottom: 24 },
  emptyButton: {
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 20,
  },
  emptyButtonText: { color: "#FFF", fontWeight: "700", fontSize: 15 },

  // Modal
  fullScreenContainer: { flex: 1 },
  fullScreenContent: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 34, flexGrow: 1 },
  sheetTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 18 },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: "#FFFFFF" },
  sheetClose: { width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  sheetCloseTxt: { fontSize: 14, color: "#FFFFFF", fontWeight: "700" },
  saveBtn: {
    backgroundColor: "#E84AAE",
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
    marginTop: 16,
  },
  saveBtnTxt: { color: "#FFF", fontSize: 15, fontWeight: "800" },
  colorRow: { marginBottom: 16 },
  colorDot: { width: 28, height: 28, borderRadius: 14, marginRight: 10 },
  colorDotSelected: { borderWidth: 3, borderColor: "#FFFFFF" },
  titleInput: {
    fontSize: 20,
    fontWeight: "700",
    color: "#24232B",
    marginBottom: 10,
    paddingVertical: 4,
  },
  bodyInput: {
    fontSize: 15,
    color: "#374151",
    lineHeight: 22,
    flex: 1,
    minHeight: 120,
  },
});
