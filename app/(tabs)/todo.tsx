import { useDatabase } from "@/hooks/useDatabase";
import {
  cancelReminderNotification,
  requestNotificationPermissions,
  scheduleTodoNotification,
} from "@/utils/notifications";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as Haptics from "expo-haptics";
import { interstitialAdManager } from "@/utils/ads";
import { useRouter, useLocalSearchParams } from "expo-router";
import React, { useMemo, useRef, useState, useEffect } from "react";
import {
  Alert,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { List, Briefcase, User, ShoppingCart, Heart, Star, Plus, X, Pencil, Calendar, Clock, Tag, AlignLeft, Check, CheckCircle2, Undo2, Trash2, CalendarDays, Bell, AlertTriangle, Search, ListTodo } from "lucide-react-native";
import { shadows } from "@/constants/shadows";
import LottieView from "lottie-react-native";

const { width } = Dimensions.get("window");

const CATEGORIES = [
  { id: "all",      label: "All",      color: "#6B7280", Icon: List },
  { id: "work",     label: "Work",     color: "#6366F1", Icon: Briefcase },
  { id: "personal", label: "Personal", color: "#F472B6", Icon: User },
  { id: "shopping", label: "Shopping", color: "#F59E0B", Icon: ShoppingCart },
  { id: "health",   label: "Health",   color: "#10B981", Icon: Heart },
];

const CAT_COLOR: Record<string, string> = {
  work:     "#6366F1",
  personal: "#F472B6",
  shopping: "#F59E0B",
  health:   "#10B981",
};

interface Todo {
  id: string;
  text: string;
  date?: string;
  time?: string;
  category: string;
  starred: boolean;
  completed: boolean;
  reminderDate?: string;
  createdAt?: string;
}

export default function TodoScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const showBack = from === "tools";
  const insets = useSafeAreaInsets();
  const { todos, addTodo: addTodoDB, updateTodo, saveTodos, Colors } = useDatabase();

  const TAB_BAR_HEIGHT = 70 + (insets.bottom > 0 ? insets.bottom : 0);

  // ── UI state ──────────────────────────────────────────────────────────
  const [filterCat, setFilterCat] = useState("all");
  const [filterMonth, setFilterMonth] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showModal, setShowModal]     = useState(false);
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  const [optionTodo, setOptionTodo]   = useState<Todo | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ── Form state ────────────────────────────────────────────────────────
  const [editingId, setEditingId]     = useState<string | null>(null);
  const [task, setTask]               = useState("");
  const [cat, setCat]                 = useState("personal");
  const [isStarred, setIsStarred]     = useState(false);
  const [dueDate, setDueDate]         = useState(() => {
    const d = new Date(); d.setMinutes(d.getMinutes() + 60); return d;
  });
  const [showDate, setShowDate]       = useState(false);
  const [showTime, setShowTime]       = useState(false);
  const [showDueSection, setShowDueSection] = useState(false);

  // ── Helpers ───────────────────────────────────────────────────────────
  const openAddModal = () => {
    setEditingId(null);
    setTask("");
    setCat("personal");
    setIsStarred(false);
    setDueDate(new Date(Date.now() + 60 * 60000));
    setIsSubmitting(false);
    setShowModal(true);
  };

  const openEditModal = (todo: Todo) => {
    setEditingId(todo.id);
    setTask(todo.text);
    setCat(todo.category);
    setIsStarred(todo.starred);
    setDueDate(todo.reminderDate ? new Date(todo.reminderDate) : new Date());
    setShowDueSection(!!todo.reminderDate);
    setIsSubmitting(false);
    setShowModal(true);
  };

  const handleSave = async () => {
    if (isSubmitting || !task.trim()) return;
    setIsSubmitting(true);
    try {
      const reminderDateStr = showDueSection ? dueDate.toISOString() : undefined;
      if (editingId) {
        await updateTodo(editingId, {
          text: task,
          date: showDueSection ? dueDate.toISOString().slice(0, 10) : undefined,
          time: showDueSection ? dueDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : undefined,
          category: cat,
          starred: isStarred,
          reminderDate: reminderDateStr,
        });
        await cancelReminderNotification(editingId);
        if (reminderDateStr && dueDate.getTime() > Date.now()) {
          const ok = await requestNotificationPermissions();
          if (ok)
            await scheduleTodoNotification(editingId, task, dueDate);
        }
      } else {
        const id = await addTodoDB({
          text: task,
          date: showDueSection ? dueDate.toISOString().slice(0, 10) : undefined,
          time: showDueSection ? dueDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : undefined,
          category: cat,
          starred: isStarred,
          completed: false,
          reminderDate: reminderDateStr,
          createdAt: new Date().toISOString(),
        });
        if (reminderDateStr && dueDate.getTime() > Date.now()) {
          const ok = await requestNotificationPermissions();
          if (ok)
            await scheduleTodoNotification(id, task, dueDate);
        }
        interstitialAdManager.showAd();
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowModal(false);
    } catch (e) {
      console.error(e);
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleComplete = async (todo: Todo) => {
    await updateTodo(todo.id, { completed: !todo.completed });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };

  const deleteTodo = (id: string) => {
    Alert.alert("Delete Task?", "This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          const updated = todos.filter((t: Todo) => t.id !== id);
          await saveTodos(updated);
          await cancelReminderNotification(id);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        },
      },
    ]);
  };

  const handlePress = (todo: Todo) => {
    setOptionTodo(todo);
    setShowOptionsModal(true);
  };

  const closeOptionsModal = () => {
    setShowOptionsModal(false);
    setOptionTodo(null);
  };

  // ── Filtering ─────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let list = [...todos] as Todo[];
    if (filterCat === "starred") list = list.filter(t => t.starred);
    else if (filterCat !== "all") list = list.filter(t => t.category === filterCat);
    if (searchQuery) list = list.filter(t => t.text.toLowerCase().includes(searchQuery.toLowerCase()));
    if (filterMonth !== "all") {
      const now = new Date();
      const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      list = list.filter(t => {
        // Use due date, reminder date, or creation date
        const d = t.date || t.reminderDate || t.createdAt;
        if (!d) {
          // Old tasks without any date: show them in the current month
          return filterMonth === thisMonth;
        }
        // Read YYYY-MM-DD directly to avoid timezone month shift
        const iso = /^(\d{4})-(\d{2})/.exec(d);
        if (iso) return `${iso[1]}-${iso[2]}` === filterMonth;
        const dt = new Date(d);
        if (isNaN(dt.getTime())) return filterMonth === thisMonth;
        const m = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
        return m === filterMonth;
      });
    }
    return list;
  }, [todos, filterCat, searchQuery, filterMonth]);

  const pending   = filtered.filter(t => !t.completed);
  const completed = filtered.filter(t => t.completed);
  const doneCount = todos.filter((t: Todo) => t.completed).length;
  const totalCount = todos.length;
  const pendingCount = totalCount - doneCount;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const isOverdue = (todo: Todo) => {
    if (!todo.reminderDate || todo.completed) return false;
    return new Date(todo.reminderDate).getTime() < Date.now();
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* ── HEADER ── */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>My Tasks</Text>
          <Text style={styles.headerSub}>{doneCount}/{totalCount} done today</Text>
        </View>
        {/* Month picker pills in header (same as Income & Expense) */}
        <View style={styles.monthPicker}>
          <TouchableOpacity onPress={() => {
            const d = filterMonth === "all" ? new Date() : new Date(filterMonth + "-01");
            d.setMonth(d.getMonth() - 1);
            setFilterMonth(d.toISOString().slice(0, 7));
          }} style={styles.monthArrowBtn}>
            <Text style={[styles.monthArrowTxt, { color: Colors.primary }]}>‹</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setFilterMonth("all")} style={[styles.monthPill, { backgroundColor: `${Colors.primary}15` }]}>
            <Text style={[styles.monthPillText, { color: Colors.primary }]}>
              {filterMonth === "all" ? "All" : new Date(filterMonth + "-01").toLocaleString("default", { month: "short", year: "2-digit" })}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => {
            const d = filterMonth === "all" ? new Date() : new Date(filterMonth + "-01");
            d.setMonth(d.getMonth() + 1);
            setFilterMonth(d.toISOString().slice(0, 7));
          }} style={styles.monthArrowBtn}>
            <Text style={[styles.monthArrowTxt, { color: Colors.primary }]}>›</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── BIG PROGRESS CARD (hero card style) ── */}
      <View style={styles.balanceCard}>
        <View style={styles.balanceCardInner}>
          <View style={styles.balanceLeft}>
            <View style={styles.balanceLabelRow}>
              <Text style={styles.balanceLabelTxt}>Task Progress</Text>
              <View style={[styles.balanceBadge, { backgroundColor: pct >= 100 ? "#10B98125" : `${Colors.primary}25` }]}>
                <Text style={[styles.balanceBadgeText, { color: pct >= 100 ? "#10B981" : Colors.primary }]}>
                  {pct >= 100 ? "ALL DONE" : "IN PROGRESS"}
                </Text>
              </View>
            </View>
            <Text style={[styles.balanceAmount, { color: pct >= 100 ? "#10B981" : "#171717" }]}>{pct}%</Text>
            <View style={styles.savingsRow}>
              <View style={styles.savingsBar}>
                <View style={[styles.savingsFill, { width: `${pct}%`, backgroundColor: pct >= 100 ? "#10B981" : Colors.primary }]} />
              </View>
              <Text style={[styles.savingsPct, { color: pct >= 100 ? "#10B981" : Colors.primary }]}>
                {pct}% done
              </Text>
            </View>
            <View style={styles.balanceRow}>
              <View style={styles.balanceItem}>
                <View style={[styles.balanceDot, { backgroundColor: "#10B981" }]} />
                <View>
                  <Text style={styles.balanceItemLabel}>Done</Text>
                  <Text style={[styles.balanceItemValue, { color: "#10B981" }]}>{doneCount} tasks</Text>
                </View>
              </View>
              <View style={styles.balanceDivider} />
              <View style={styles.balanceItem}>
                <View style={[styles.balanceDot, { backgroundColor: Colors.primary }]} />
                <View>
                  <Text style={styles.balanceItemLabel}>Pending</Text>
                  <Text style={[styles.balanceItemValue, { color: Colors.primary }]}>{pendingCount} tasks</Text>
                </View>
              </View>
            </View>
          </View>
          <LottieView
            source={
              pct === 100
                ? require("@/assets/smiley_emoji.json")
                : require("@/assets/Smiley.json")
            }
            autoPlay
            loop
            style={styles.balanceLottie}
          />
        </View>
      </View>

      {/* ── SEARCH BAR (same as Income & Expense) ── */}
      <View style={styles.searchBox}>
        <View style={styles.searchIcon}>
          <Search size={16} color="#9CA3AF" />
        </View>
        <TextInput
          style={styles.searchInput}
          placeholder="Search tasks..."
          placeholderTextColor="#9CA3AF"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery("")}>
            <X size={16} color="#9CA3AF" />
          </TouchableOpacity>
        )}
      </View>

      {/* ── CATEGORY FILTER CHIPS ── */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterRow}
        contentContainerStyle={styles.filterRowContent}
      >
        {[{ id: "all", label: "All", Icon: List, color: "#6B7280" }, { id: "starred", label: "Starred", Icon: Star, color: "#F59E0B" }, ...CATEGORIES.slice(1)].map(c => {
          const Icon = (c as any).Icon;
          const active = filterCat === c.id;
          return (
          <TouchableOpacity
            key={c.id}
            style={[
              styles.filterChip,
              active && { backgroundColor: Colors.primary, borderColor: Colors.primary }
            ]}
            onPress={() => setFilterCat(c.id)}
          >
            {Icon && <Icon size={14} color={active ? "#FFF" : "#9CA3AF"} />}
            <Text style={[styles.filterText, active && styles.filterTextActive]}>
              {c.label}
            </Text>
          </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* ── TODO LIST ── */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.list, { paddingBottom: TAB_BAR_HEIGHT + 20 }]}
      >
        {pending.length === 0 && completed.length === 0 ? (
          <View style={styles.empty}>
            <LottieView
              source={require("@/assets/Smiley.json")}
              autoPlay loop
              style={styles.emptyLottie}
            />
            <Text style={styles.emptyTitle}>All clear!</Text>
            <Text style={styles.emptySubtitle}>No tasks here. Add your first task.</Text>
            <TouchableOpacity
              style={[styles.emptyBtn, { backgroundColor: Colors.primary, shadowColor: Colors.primary }]}
              onPress={openAddModal}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Plus size={16} color="#FFF" />
                <Text style={styles.emptyBtnText}>Add Task</Text>
              </View>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Pending */}
            {pending.length > 0 && (
              <>
                <Text style={styles.sectionLabel}>To Do · {pending.length}</Text>
                {pending.map(todo => (
                  <TodoCard
                    key={todo.id}
                    todo={todo}
                    onPress={() => handlePress(todo)}
                    onToggle={() => toggleComplete(todo)}
                    overdue={isOverdue(todo)}
                  />
                ))}
              </>
            )}

            {/* Completed */}
            {completed.length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { marginTop: 16 }]}>Done · {completed.length}</Text>
                {completed.map(todo => (
                  <TodoCard
                    key={todo.id}
                    todo={todo}
                    onPress={() => handlePress(todo)}
                    onToggle={() => toggleComplete(todo)}
                    overdue={false}
                  />
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* ── FAB ── */}
      <TouchableOpacity
        style={[styles.fab, { bottom: TAB_BAR_HEIGHT + 16, backgroundColor: Colors.primary, shadowColor: Colors.primary }]}
        onPress={openAddModal}
        activeOpacity={0.85}
      >
        <Plus size={26} color="#FFF" />
      </TouchableOpacity>

      {/* ── ADD / EDIT MODAL ── */}
      {/* Task options popup */}
      <Modal visible={showOptionsModal} transparent animationType="fade" onRequestClose={closeOptionsModal}>
        <View style={styles.optionsOverlay}>
          <View style={styles.optionsCard}>
            <View style={styles.optionsHeader}>
              <Text style={styles.optionsTitle} numberOfLines={1}>{optionTodo?.text}</Text>
              <TouchableOpacity onPress={closeOptionsModal} style={styles.optionsClose}>
                <X size={15} color="#FFF" />
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.optionRow} onPress={() => { if (optionTodo) toggleComplete(optionTodo); closeOptionsModal(); }}>
              {optionTodo?.completed
                ? <Undo2 size={18} color="#F59E0B" />
                : <CheckCircle2 size={18} color="#10B981" />}
              <Text style={[styles.optionText, { color: optionTodo?.completed ? "#F59E0B" : "#10B981" }]}>
                {optionTodo?.completed ? "Undo (Mark as Pending)" : "Mark as Done"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.optionRow} onPress={() => { closeOptionsModal(); if (optionTodo) openEditModal(optionTodo); }}>
              <Pencil size={18} color="#FFFFFF" />
              <Text style={styles.optionText}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.optionRow} onPress={() => { if (optionTodo) updateTodo(optionTodo.id, { starred: !optionTodo.starred }); closeOptionsModal(); }}>
              <Star size={18} color="#F59E0B" fill={optionTodo?.starred ? "#F59E0B" : "transparent"} />
              <Text style={styles.optionText}>{optionTodo?.starred ? "Unstar" : "Star"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.optionRow} onPress={() => { if (optionTodo) deleteTodo(optionTodo.id); closeOptionsModal(); }}>
              <Trash2 size={18} color="#EF4444" />
              <Text style={[styles.optionText, { color: "#EF4444" }]}>Delete</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.optionRow} onPress={closeOptionsModal}>
              <X size={18} color="#FFFFFF" />
              <Text style={styles.optionText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={showModal} transparent={false} animationType="slide">
        <SafeAreaView style={styles.fullScreenContainer} edges={["top", "bottom"]}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.fullScreenContent} showsVerticalScrollIndicator={false}>
              {/* Header */}
              <View style={styles.taskModalHeader}>
                <View style={styles.taskModalHeaderLeft}>
                  <View style={[styles.taskModalIcon, { backgroundColor: Colors.primary + "25" }]}>
                    {editingId ? <Pencil size={18} color={Colors.primary} /> : <Plus size={18} color={Colors.primary} />}
                  </View>
                  <Text style={styles.taskModalTitle}>{editingId ? "Edit Task" : "New Task"}</Text>
                </View>
                <TouchableOpacity onPress={() => setShowModal(false)} style={styles.taskModalClose}>
                  <X size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              {/* Task input */}
              <View style={styles.formLabelRow}>
                <AlignLeft size={13} color="rgba(255,255,255,0.65)" />
                <Text style={styles.formLabel}>Task Title</Text>
              </View>
              <View style={[styles.inputContainer, { borderColor: Colors.primary }]}>
                <TextInput
                  style={styles.taskInputFlat}
                  placeholder="What do you need to do?"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  value={task}
                  onChangeText={setTask}
                  multiline
                  autoFocus
                />
              </View>

              {/* Category */}
              <View style={styles.formLabelRow}>
                <Tag size={13} color="rgba(255,255,255,0.65)" />
                <Text style={styles.formLabel}>Category</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24, marginBottom: 18 }} contentContainerStyle={{ paddingHorizontal: 24 }}>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {CATEGORIES.slice(1).map(c => (
                    <TouchableOpacity
                      key={c.id}
                      style={[styles.formCatChip, cat === c.id && { backgroundColor: c.color || "#F472B6", borderColor: c.color || "#F472B6" }]}
                      onPress={() => setCat(c.id)}
                      activeOpacity={0.8}
                    >
                      {(() => { const Icon = (c as any).Icon; return Icon ? <Icon size={15} color={cat === c.id ? "#FFF" : "rgba(255,255,255,0.65)"} /> : null; })()}
                      <Text style={[styles.formCatText, cat === c.id && { color: "#FFF" }]}>{c.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              {/* Date / Time (collapsible) */}
              <TouchableOpacity
                style={[styles.starRow, showDueSection && { backgroundColor: "#10B981", borderColor: "#10B981" }]}
                onPress={() => setShowDueSection(!showDueSection)}
                activeOpacity={0.8}
              >
                <View style={[styles.optionIconBox, showDueSection && { backgroundColor: "rgba(255,255,255,0.22)" }]}>
                  <Calendar size={17} color={showDueSection ? "#FFFFFF" : "rgba(255,255,255,0.7)"} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.starText, showDueSection && { color: "#FFFFFF" }]}>
                    {showDueSection ? "Due date & time" : "Set due date & time"}
                  </Text>
                  <Text style={[styles.starSubText, showDueSection && { color: "rgba(255,255,255,0.8)" }]}>
                    {showDueSection ? "Tap to change or hide" : "Get a reminder for this task"}
                  </Text>
                </View>
                {showDueSection && (
                  <View style={[styles.optionPill, { backgroundColor: "rgba(255,255,255,0.25)" }]}>
                    <Check size={12} color="#FFF" />
                  </View>
                )}
              </TouchableOpacity>

              {showDueSection && (
                <>
                  <View style={styles.dateRow}>
                    <TouchableOpacity style={styles.datePill} onPress={() => setShowDate(true)}>
                      <Calendar size={15} color={Colors.primary} />
                      <Text style={styles.datePillText}>{dueDate.toLocaleDateString()}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.datePill} onPress={() => setShowTime(true)}>
                      <Clock size={15} color={Colors.primary} />
                      <Text style={styles.datePillText}>{dueDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text>
                    </TouchableOpacity>
                  </View>

                  {showDate && (
                    <DateTimePicker
                      value={dueDate}
                      mode="date"
                      display={Platform.OS === "ios" ? "inline" : "default"}
                      onChange={(_, d) => { setShowDate(false); if (d) setDueDate(d); }}
                    />
                  )}
                  {showTime && (
                    <DateTimePicker
                      value={dueDate}
                      mode="time"
                      display={Platform.OS === "ios" ? "inline" : "default"}
                      onChange={(_, d) => { setShowTime(false); if (d) setDueDate(d); }}
                    />
                  )}
                </>
              )}

              {/* Star */}
              <TouchableOpacity
                style={[
                  styles.starRow,
                  isStarred && { backgroundColor: "#F59E0B", borderColor: "#F59E0B" },
                ]}
                onPress={() => setIsStarred(!isStarred)}
                activeOpacity={0.8}
              >
                <View style={[styles.optionIconBox, isStarred && { backgroundColor: "rgba(255,255,255,0.22)" }]}>
                  <Star size={17} color={isStarred ? "#FFFFFF" : "rgba(255,255,255,0.7)"} fill={isStarred ? "#FFFFFF" : "transparent"} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.starText, isStarred && { color: "#FFFFFF" }]}>
                    {isStarred ? "Starred" : "Mark as starred"}
                  </Text>
                  <Text style={[styles.starSubText, isStarred && { color: "rgba(255,255,255,0.8)" }]}>
                    {isStarred ? "Important task — shown on top" : "Pin this task as important"}
                  </Text>
                </View>
                {isStarred && (
                  <View style={[styles.optionPill, { backgroundColor: "rgba(255,255,255,0.25)" }]}>
                    <Check size={12} color="#FFF" />
                  </View>
                )}
              </TouchableOpacity>

              {/* Save */}
              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  { backgroundColor: Colors.primary, shadowColor: Colors.primary },
                  (!task.trim() || isSubmitting) && { opacity: 0.5 },
                ]}
                onPress={handleSave}
                disabled={!task.trim() || isSubmitting}
                activeOpacity={0.85}
              >
                <Check size={18} color="#FFF" />
                <Text style={styles.saveBtnText}>
                  {isSubmitting ? "Saving…" : editingId ? "Update Task" : "Add Task"}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ── Todo Card Component ─────────────────────────────────────────────────────
function TodoCard({ todo, onPress, onToggle, overdue }: {
  todo: Todo;
  onPress: () => void;
  onToggle: () => void;
  overdue: boolean;
}) {
  const color = CAT_COLOR[todo.category] || "#F472B6";
  const scale = useRef(new Animated.Value(1)).current;
  const catInfo = CATEGORIES.find(c => c.id === todo.category);

  const handleToggle = () => {
    Animated.sequence([
      Animated.spring(scale, { toValue: 0.95, useNativeDriver: true, friction: 8 }),
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 8 }),
    ]).start();
    onToggle();
  };

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity
        style={[styles.card, todo.completed && styles.cardDone, overdue && styles.cardOverdue]}
        onPress={onPress}
        onLongPress={handleToggle}
        activeOpacity={0.75}
      >
        {/* Icon circle */}
        <TouchableOpacity
          style={[styles.txIcon, { backgroundColor: todo.completed ? "rgba(255,255,255,0.12)" : `${color}25` }]}
          onPress={handleToggle}
        >
          {todo.completed
            ? <CheckCircle2 size={20} color="#10B981" />
            : (catInfo?.Icon ? <catInfo.Icon size={20} color={color} /> : <ListTodo size={20} color={color} />)}
        </TouchableOpacity>

        {/* Content */}
        <View style={styles.txInfo}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Text style={[styles.txNote, { flexShrink: 1 }, todo.completed && { color: "#9CA3AF", textDecorationLine: "line-through" }]} numberOfLines={1}>
              {todo.text}
            </Text>
            {todo.starred && <Star size={12} color="#F59E0B" fill="#F59E0B" />}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={styles.txCat}>{catInfo?.label || todo.category}</Text>
            {todo.date && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                <CalendarDays size={10} color={overdue ? "#EF4444" : "#9CA3AF"} />
                <Text style={[styles.txTime, overdue && { color: "#EF4444" }]}>{todo.date}</Text>
              </View>
            )}
            {todo.reminderDate && <Bell size={10} color="#9CA3AF" />}
          </View>
        </View>

        {/* Right: time + done button */}
        <View style={styles.txRight}>
          {todo.time && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              {overdue && <AlertTriangle size={11} color="#EF4444" />}
              <Text style={[styles.txAmount, { color: overdue ? "#EF4444" : "#FFFFFF" }]}>
                {todo.time}
              </Text>
            </View>
          )}
          <TouchableOpacity
            style={[styles.doneBtn, todo.completed && styles.doneBtnActive]}
            onPress={handleToggle}
            activeOpacity={0.7}
          >
            {todo.completed && <Check size={12} color="#FFF" />}
            <Text style={[styles.doneBtnText, todo.completed && styles.doneBtnTextActive]}>
              {todo.completed ? "Done" : "Done"}
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#34343B" },

  // Header (same as Income & Expense)
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8,
  },
  headerLeft: {},
  headerTitle: { fontSize: 20, fontWeight: "900", color: "#FFFFFF", letterSpacing: -0.5 },
  headerSub: { fontSize: 12, color: "#9CA3AF", marginTop: 2, fontWeight: "500" },

  // Month picker in header
  monthPicker: { flexDirection: "row", alignItems: "center", gap: 6 },
  monthArrowBtn: {
    width: 30, height: 30, borderRadius: 15,
    backgroundColor: "#F3F4F6", alignItems: "center", justifyContent: "center",
  },
  monthArrowTxt: { fontSize: 20, color: "#9CA3AF", fontWeight: "700", lineHeight: 24 },
  monthPill: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20,
    minWidth: 72, alignItems: "center",
  },
  monthPillText: { fontSize: 13, fontWeight: "800", color: "#FFFFFF" },

  // Big progress card (white hero card style, matches Bill Reminders)
  balanceCard: {
    marginHorizontal: 16, backgroundColor: "#FFFFFF", borderRadius: 22,
    padding: 12, marginBottom: 8,
    shadowColor: "#000", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.07, shadowRadius: 18, elevation: 3,
    overflow: "hidden",
  },
  balanceCardInner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  balanceLeft: { flex: 1, paddingRight: 6 },
  balanceLottie: { width: 64, height: 64 },
  balanceLabelRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  balanceLabelTxt: { fontSize: 10, color: "#6B7280", fontWeight: "800", letterSpacing: 0.8 },
  balanceBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  balanceBadgeText: { fontSize: 9, fontWeight: "800", letterSpacing: 0.5 },
  balanceAmount: { fontSize: 24, fontWeight: "900", letterSpacing: -0.8, marginBottom: 6 },
  savingsRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  savingsBar: {
    flex: 1, height: 6, borderRadius: 6, overflow: "hidden",
    backgroundColor: "#F3F4F6",
  },
  savingsFill: { height: 6, borderRadius: 6 },
  savingsPct: { fontSize: 10, fontWeight: "700", minWidth: 54 },
  balanceRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  balanceItem: {
    flex: 1, flexDirection: "row", alignItems: "center", gap: 7,
    backgroundColor: "#F8FAFC", borderRadius: 12, paddingVertical: 6, paddingHorizontal: 9,
    borderWidth: 1, borderColor: "#F1F5F9",
  },
  balanceDot: { width: 7, height: 7, borderRadius: 4 },
  balanceItemLabel: { fontSize: 9, color: "#6B7280", fontWeight: "700", letterSpacing: 0.4, marginBottom: 1 },
  balanceItemValue: { fontSize: 13, fontWeight: "900" },
  balanceDivider: { width: 0 },

  // Search bar (same as Income & Expense)
  searchBox: {
    flexDirection: "row", alignItems: "center", backgroundColor: "#34343B",
    borderRadius: 16, marginHorizontal: 16, paddingHorizontal: 14,
    height: 44, marginBottom: 8, gap: 10,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.18)",
  },
  searchIcon: { alignItems: "center", justifyContent: "center" },
  searchInput: { flex: 1, fontSize: 14, color: "#FFFFFF", fontWeight: "500" },

  // Filter chips (same as Income & Expense)
  filterRow: { marginBottom: 8, flexGrow: 0 },
  filterRowContent: { paddingHorizontal: 16, gap: 8 },
  filterChip: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12,
    backgroundColor: "#34343B", borderWidth: 1, borderColor: "rgba(255,255,255,0.18)",
  },
  filterText: { fontSize: 12, fontWeight: "700", color: "#9CA3AF" },
  filterTextActive: { color: "#FFF" },

  // List
  list: { paddingHorizontal: 16 },
  sectionLabel: { fontSize: 12, fontWeight: "700", color: "#9CA3AF", marginBottom: 4, marginTop: 2 },

  // Empty
  empty: { alignItems: "center", paddingTop: 20 },
  emptyLottie: { width: 180, height: 180 },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: "#FFFFFF", marginBottom: 6, marginTop: 8 },
  emptySubtitle: { fontSize: 13, color: "#9CA3AF", textAlign: "center", marginBottom: 24, paddingHorizontal: 30, lineHeight: 20 },
  emptyBtn: {
    paddingHorizontal: 28, paddingVertical: 14, borderRadius: 20,
    shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 4,
  },
  emptyBtnText: { color: "#FFF", fontWeight: "800", fontSize: 15 },

  // Todo Card (income/expense style)
  card: {
    backgroundColor: "#34343B", borderRadius: 16, padding: 14,
    flexDirection: "row", alignItems: "center", marginBottom: 8,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.18)",
    shadowColor: "#000", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.04, shadowRadius: 10, elevation: 2,
  },
  cardDone: { opacity: 0.6 },
  cardOverdue: { borderWidth: 1.5, borderColor: "rgba(239,68,68,0.6)" },
  txIcon: {
    width: 46, height: 46, borderRadius: 23,
    alignItems: "center", justifyContent: "center", marginRight: 12,
  },
  txIconText: { fontSize: 22 },
  txInfo: { flex: 1 },
  txNote: { fontSize: 14, fontWeight: "700", color: "#FFFFFF", marginBottom: 3 },
  txCat: { fontSize: 11, color: "#9CA3AF", fontWeight: "500" },
  txRight: { alignItems: "flex-end", gap: 6 },
  doneBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.1)" },
  doneBtnActive: { backgroundColor: "#10B981" },
  doneBtnText: { fontSize: 11, fontWeight: "700", color: "#CBD5E1" },
  doneBtnTextActive: { color: "#FFF" },
  txAmount: { fontSize: 13, fontWeight: "700", color: "#FFFFFF" },
  txTime: { fontSize: 10, color: "#9CA3AF", marginTop: 1 },

  // FAB
  fab: {
    position: "absolute", right: 24, width: 58, height: 58, borderRadius: 29,
    alignItems: "center", justifyContent: "center",
    ...shadows.brand,
  },
  fabText: { fontSize: 28, color: "#FFF", lineHeight: 34 },

  // Task options popup
  optionsOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", alignItems: "center", padding: 24 },
  optionsCard: { width: "100%", backgroundColor: "#34343B", borderRadius: 20, padding: 20, ...shadows.card },
  optionsHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  optionsTitle: { fontSize: 16, fontWeight: "800", color: "#FFF", flex: 1, marginRight: 10 },
  optionsClose: { width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  optionsCloseText: { color: "#FFF", fontSize: 14, fontWeight: "700" },
  optionRow: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.08)", flexDirection: "row", alignItems: "center", gap: 10 },
  optionText: { fontSize: 15, fontWeight: "600", color: "#FFF" },

  // Modal (Now Full Screen)
  fullScreenContainer: { flex: 1, backgroundColor: "#34343B" },
  fullScreenContent: { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 34 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  modalSheet: {
    backgroundColor: "#FFF", borderTopLeftRadius: 32, borderTopRightRadius: 32,
    maxHeight: "92%", paddingBottom: Platform.OS === "ios" ? 40 : 24,
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#E5E7EB", alignSelf: "center", marginTop: 12, marginBottom: 4 },
  sheetContent: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 },
  sheetTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 18 },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: "#171717" },

  // New Task modal header
  taskModalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 20 },
  taskModalHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  taskModalIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  taskModalTitle: { fontSize: 19, fontWeight: "800", color: "#FFFFFF" },
  taskModalClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },

  formLabelRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10, marginTop: 4 },
  optionIconBox: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" },
  optionPill: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  starSubText: { fontSize: 11, color: "rgba(255,255,255,0.45)", fontWeight: "500", marginTop: 2 },
  formCatChip: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14,
    backgroundColor: "#2A2A32", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.12)",
  },
  sheetClose: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#F3F4F6", alignItems: "center", justifyContent: "center" },
  sheetCloseText: { fontSize: 14, color: "#6B7280", fontWeight: "700" },

  inputContainer: {
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.12)",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#2A2A32",
    marginBottom: 18,
  },
  taskInputFlat: {
    fontSize: 15,
    color: "#FFFFFF",
    fontWeight: "600",
    minHeight: 80,
    textAlignVertical: "top",
  },
  taskInput: {
    backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 16, padding: 16,
    fontSize: 16, color: "#FFFFFF", minHeight: 90, textAlignVertical: "top",
    fontWeight: "600", marginBottom: 20,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.15)",
  },
  formLabel: { fontSize: 13, fontWeight: "700", color: "rgba(255,255,255,0.65)", marginBottom: 0, marginTop: 0 },
  formCatEmoji: { fontSize: 18 },
  formCatText: { fontSize: 13, fontWeight: "700", color: "rgba(255,255,255,0.7)" },

  dateRow: { flexDirection: "row", gap: 10, marginBottom: 16, marginTop: -6 },
  datePill: {
    flex: 1, flexDirection: "row", gap: 8,
    backgroundColor: "#2A2A32", borderRadius: 14, paddingVertical: 12,
    alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
  },
  datePillText: { fontSize: 13, fontWeight: "700", color: "#FFFFFF" },

  starRow: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: "#2A2A32", borderRadius: 16, padding: 12, marginBottom: 14,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
  },
  starRowActive: { backgroundColor: "rgba(245,158,11,0.14)", borderWidth: 1, borderColor: "#F59E0B" },
  starText: { fontSize: 14, fontWeight: "700", color: "rgba(255,255,255,0.85)" },

  saveBtn: {
    borderRadius: 20, paddingVertical: 17, alignItems: "center",
    justifyContent: "center", flexDirection: "row", gap: 8,
    shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 5,
    marginTop: 24,
  },
  saveBtnText: { color: "#FFF", fontSize: 16, fontWeight: "800" },
});
