import { formatInputWithCommas, formatWithCommas } from "@/constants/theme";
import { Reminder, useDatabase } from "@/hooks/useDatabase";
import {
  cancelReminderNotification,
  requestNotificationPermissions,
  scheduleCycleReminderNotifications,
  scheduleMonthlyReminderNotification,
  scheduleReminderNotification,
} from "@/utils/notifications";
import { getCycleLabel, getDueDatesInMonth, getDueInfo, getIntervalDays, getUpcomingCycleDates, getWeekday, getWeekOrdinal, ReminderCycle, WEEKDAY_NAMES } from "@/utils/reminderDates";
import { exportRemindersToCSV, exportRemindersToPDF, monthKey } from "@/utils/export";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as Haptics from "expo-haptics";
import LottieView from "lottie-react-native";
import React, { useEffect, useMemo, useState } from "react";

import {
  Alert,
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
  DeviceEventEmitter,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell, Eye, Trash2, Check, ChevronLeft, X, Edit2, Calendar, Clock } from "lucide-react-native";

const { width } = Dimensions.get("window");

const BILL_TYPES = [
  { id: "emi",  emoji: "💳", label: "EMI",  color: "#6366F1" },
  { id: "loan", emoji: "🏦", label: "Loan", color: "#F59E0B" },
  { id: "bill", emoji: "📄", label: "Bill", color: "#F472B6" },
];

// Quick-pick bill suggestions for the New Bill Reminder popup
const BILL_SUGGESTIONS = [
  { emoji: "💳", name: "Credit Card Bill", type: "bill", dueDay: "5" },
  { emoji: "🏠", name: "House Rent", type: "bill", dueDay: "5" },
  { emoji: "💡", name: "Electricity Bill", type: "bill", dueDay: "10" },
  { emoji: "📱", name: "Mobile Recharge", type: "bill", dueDay: "15" },
  { emoji: "🌐", name: "Internet Bill", type: "bill", dueDay: "10" },
  { emoji: "🎬", name: "Netflix", type: "bill", dueDay: "20" },
  { emoji: "🚗", name: "Car Loan EMI", type: "emi", dueDay: "7" },
  { emoji: "🛡️", name: "Insurance Premium", type: "loan", dueDay: "12" },
];

const ALERT_OPTIONS = [
  { id: "none",          label: "No Alert" },
  { id: "on_day",        label: "On Due Day" },
  { id: "2_days_before", label: "2 Days Before" },
  { id: "both",          label: "Both" },
  { id: "custom",        label: "Custom Date" },
];

const TYPE_COLOR: Record<string, string> = {
  emi:  "#6366F1",
  loan: "#F59E0B",
  bill: "#F472B6",
};
const TYPE_EMOJI: Record<string, string> = {
  emi:  "💳",
  loan: "🏦",
  bill: "📄",
};

export default function RemindersScreen() {
  const insets = useSafeAreaInsets();
  const {
    reminders, addReminder, updateReminder, deleteReminder,
    markReminderPaid, settings, Colors,
  } = useDatabase();

  const TAB_BAR_HEIGHT = 70 + (insets.bottom > 0 ? insets.bottom : 0);
  const currency = settings?.currency || "₹";

  const [tick, setTick] = useState(0);
  const [showModal, setShowModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [selectedReminder, setSelectedReminder] = useState<Reminder | null>(null);
  const [detailTab, setDetailTab] = useState<"progress" | "history">("progress");
  const [payCount, setPayCount] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<"all" | "emi" | "loan" | "bill">("all");
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
  });

  // Form state
  const [name, setName]               = useState("");
  const [amount, setAmount]           = useState("");
  const [dueDay, setDueDay]           = useState("");
  const [type, setType]               = useState<"loan" | "emi" | "bill">("emi");
  const [totalMonths, setTotalMonths] = useState("");
  const [paidMonthsInput, setPaidMonthsInput] = useState("");
  const [alertType, setAlertType]     = useState<"on_day" | "2_days_before" | "both" | "none" | "custom">("on_day");
  const [date, setDate]               = useState(new Date(Date.now() + 5 * 60000));
  const [showDate, setShowDate]       = useState(false);
  const [showTime, setShowTime]       = useState(false);
  const [cycleType, setCycleType]     = useState<ReminderCycle>("monthly");
  const [cycleStartDate, setCycleStartDate] = useState(new Date());
  const [showCycleStart, setShowCycleStart] = useState(false);
  const [intervalDays, setIntervalDays] = useState("28");
  const [weekOrdinal, setWeekOrdinal]   = useState(1); // 1..4, 5 = last
  const [weekday, setWeekday]           = useState(5); // 0 = Sunday ... 6 = Saturday

  // Live countdown
  useEffect(() => {
    const timer = setInterval(() => setTick(t => t + 1), 60000);
    return () => clearInterval(timer);
  }, []);

  const currentMonth = useMemo(() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
  }, [tick]);

  // Selected month helpers
  const [selYear, selMon] = selectedMonth.split("-").map(Number);
  const selMonthIndex = selMon - 1;
  const isCurrentMonthSelected = selectedMonth === currentMonth;
  const selectedMonthLabel = new Date(selYear, selMonthIndex, 1).toLocaleString("default", { month: "short", year: "2-digit" });
  const shiftMonth = (delta: number) => {
    const d = new Date(selYear, selMonthIndex + delta, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };
  const paidEntriesFor = (r: Reminder) => (r.paymentHistory || []).filter(h => monthKey(h.date) === selectedMonth);

  const pendingReminders = useMemo(() => {
    const list = reminders || [];
    if (selectedMonth === currentMonth) {
      return list.filter(r => !r.isCompleted && !getDueInfo(r).isPaid);
    }
    return list.filter(r => {
      if (r.isCompleted) return false;
      const dueDates = getDueDatesInMonth(r, selYear, selMonthIndex);
      if (!dueDates.length) return false;
      const paidCount = paidEntriesFor(r).length;
      return paidCount < dueDates.length;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminders, currentMonth, selectedMonth, tick]);

  const paidReminders = useMemo(() => {
    const list = reminders || [];
    if (selectedMonth === currentMonth) {
      return list.filter(r => !r.isCompleted && getDueInfo(r).isPaid);
    }
    return list.filter(r => !r.isCompleted && paidEntriesFor(r).length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminders, currentMonth, selectedMonth, tick]);

  const filteredPending = useMemo(() =>
    filterType === "all" ? pendingReminders : pendingReminders.filter(r => r.type === filterType),
    [pendingReminders, filterType]);

  const filteredPaid = useMemo(() =>
    filterType === "all" ? paidReminders : paidReminders.filter(r => r.type === filterType),
    [paidReminders, filterType]);

  const totalDue = useMemo(() =>
    pendingReminders.reduce((s, r) => s + r.amount, 0), [pendingReminders]);

  const totalPaid = useMemo(() =>
    paidReminders.reduce((s, r) => s + r.amount, 0), [paidReminders]);

  // Most urgent bill (by due date in the selected month, cycle-aware)
  const mostUrgent = useMemo(() => {
    if (!pendingReminders.length) return null;
    const dueTime = (r: Reminder): number => {
      if (selectedMonth === currentMonth) return getDueInfo(r).date.getTime();
      const ds = getDueDatesInMonth(r, selYear, selMonthIndex);
      if (!ds.length) return Number.MAX_SAFE_INTEGER;
      const paidCount = paidEntriesFor(r).length;
      const d = ds[Math.min(paidCount, ds.length - 1)] || ds[0];
      return d ? d.getTime() : Number.MAX_SAFE_INTEGER;
    };
    return [...pendingReminders].sort((a, b) => dueTime(a) - dueTime(b))[0];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingReminders, selectedMonth, currentMonth, tick]);

  // Countdown label: live for current month, date-based for other months
  const getDisplayCountdown = (rem: Reminder): string => {
    if (selectedMonth === currentMonth) return getCountdown(rem);
    const ds = getDueDatesInMonth(rem, selYear, selMonthIndex);
    if (!ds.length) return "";
    const paidCount = paidEntriesFor(rem).length;
    const d = ds[Math.min(paidCount, ds.length - 1)] || ds[0];
    return `Due ${d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}`;
  };

  const buildExportRows = () => {
    const pend = pendingReminders.map(rem => {
      const cd = getDisplayCountdown(rem);
      const info = getDueInfo(rem);
      const status: "Pending" | "Overdue" =
        selectedMonth === currentMonth && (info.overdue || cd.includes("Overdue")) ? "Overdue" : "Pending";
      return { rem, status, countdown: cd };
    });
    const paid = paidReminders.map(rem => ({ rem, status: "Paid" as const, countdown: getDisplayCountdown(rem) }));
    return [...pend, ...paid];
  };

  const handleExportRemindersPdf = async () => {
    try {
      await exportRemindersToPDF(buildExportRows(), currency, selectedMonthLabel);
    } catch (e) {
      console.error(e);
      Alert.alert("Export failed", "Could not create the PDF file.");
    }
  };

  const handleExportRemindersCsv = async () => {
    try {
      await exportRemindersToCSV(buildExportRows(), currency);
    } catch (e) {
      console.error(e);
      Alert.alert("Export failed", "Could not create the CSV file.");
    }
  };

  const getCountdown = (rem: Reminder) => {
    const now = new Date();
    const info = getDueInfo(rem, now);
    const end = new Date(info.date.getFullYear(), info.date.getMonth(), info.date.getDate(), 23, 59, 59, 999);

    if (info.overdue && now.getTime() > end.getTime()) {
      const dueDayStart = new Date(info.date.getFullYear(), info.date.getMonth(), info.date.getDate()).getTime();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const overdueDays = Math.max(1, Math.round((todayStart - dueDayStart) / 86400000));
      return `Overdue by ${overdueDays}d`;
    }

    const diff = info.date.getTime() - now.getTime();
    if (diff <= 0) return "Due today";
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    if (days > 0) return `${days}d ${hours}h left`;
    return `${hours}h left`;
  };

  // Sync selected reminder when database changes
  const activeSelectedReminder = useMemo(() => {
    if (!selectedReminder) return null;
    return reminders?.find(r => r.id === selectedReminder.id) || null;
  }, [reminders, selectedReminder]);

  const openModal = (rem?: Reminder) => {
    if (rem) {
      setEditingId(rem.id);
      setName(rem.name);
      setAmount(formatInputWithCommas(rem.amount.toString()));
      setDueDay(rem.dueDay.toString());
      setType(rem.type);
      setTotalMonths(rem.totalMonths ? rem.totalMonths.toString() : "");
      setPaidMonthsInput(rem.paidMonths ? rem.paidMonths.toString() : "0");
      setAlertType(rem.alertType || "on_day");
      setDate(rem.customDate ? new Date(rem.customDate) : new Date(Date.now() + 5 * 60000));
      setCycleType(rem.cycleType || "monthly");
      setCycleStartDate(rem.cycleStart ? new Date(rem.cycleStart) : new Date());
      setShowCycleStart(false);
      setIntervalDays(String(getIntervalDays(rem)));
      setWeekOrdinal(getWeekOrdinal(rem));
      setWeekday(getWeekday(rem));
    } else {
      setEditingId(null);
      setName(""); setAmount(""); setDueDay(""); setTotalMonths(""); setPaidMonthsInput("0");
      setType("emi"); setAlertType("on_day");
      setDate(new Date(Date.now() + 5 * 60000));
      setCycleType("monthly");
      setCycleStartDate(new Date());
      setShowCycleStart(false);
      setIntervalDays("28");
      setWeekOrdinal(1);
      setWeekday(5);
    }
    setIsSubmitting(false);
    setShowModal(true);
  };

  const handleSave = async () => {
    if (isSubmitting || !name || !amount) return;
    if (cycleType === "monthly" && !dueDay) return;
    const parsedInterval = Math.floor(Number(intervalDays));
    if (cycleType === "every28" && (!isFinite(parsedInterval) || parsedInterval < 1 || parsedInterval > 365)) return;
    setIsSubmitting(true);
    try {
      const parsedAmount     = parseFloat(amount.replace(/,/g, ""));
      const parsedDueDay = cycleType === "every28"
        ? cycleStartDate.getDate()
        : cycleType === "first_friday"
          ? weekday + 1
          : parseInt(dueDay);
      const parsedMonths     = totalMonths ? parseInt(totalMonths) : undefined;
      const parsedPaidMonths = paidMonthsInput ? parseInt(paidMonthsInput) : 0;
      const cycleStartIso = cycleType === "every28"
        ? new Date(cycleStartDate.getFullYear(), cycleStartDate.getMonth(), cycleStartDate.getDate(), 9, 0, 0).toISOString()
        : undefined;

      const scheduleAlerts = async (targetId: string) => {
        await cancelReminderNotification(targetId);
        const ok = await requestNotificationPermissions();
        if (!ok || alertType === "none") return;
        if (alertType === "custom") {
          await scheduleReminderNotification(targetId, name, parsedAmount, date);
        } else if (cycleType === "monthly") {
          await scheduleMonthlyReminderNotification(targetId, name, parsedAmount, parsedDueDay, alertType);
        } else {
          const dates = getUpcomingCycleDates(
            {
              dueDay: parsedDueDay, cycleType, cycleStart: cycleStartIso,
              intervalDays: parsedInterval, weekOrdinal, weekday,
            },
            24
          );
          await scheduleCycleReminderNotifications(targetId, name, parsedAmount, dates, alertType);
        }
      };

      if (editingId) {
        await updateReminder(editingId, {
          name, amount: parsedAmount, dueDay: parsedDueDay,
          type, totalMonths: parsedMonths, paidMonths: parsedPaidMonths, alertType, customDate: date.toISOString(),
          cycleType, cycleStart: cycleStartIso, intervalDays: parsedInterval, weekOrdinal, weekday,
        });
        await scheduleAlerts(editingId);
      } else {
        const remId = Date.now().toString();
        await addReminder({
          name, amount: parsedAmount, dueDay: parsedDueDay,
          type, totalMonths: parsedMonths, alertType,
          paidMonths: parsedPaidMonths, customDate: date.toISOString(),
          cycleType, cycleStart: cycleStartIso, intervalDays: parsedInterval, weekOrdinal, weekday,
        });
        await scheduleAlerts(remId);
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowModal(false);
    } catch (e) { console.error(e); }
    finally { setIsSubmitting(false); }
  };

  const handleCardPress = (rem: Reminder) => {
    setSelectedReminder(rem);
    setDetailTab("progress");
    setPayCount(1);
    setShowDetailsModal(true);
  };

  const handleMarkPaidInDetails = async (remId: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await markReminderPaid(remId, true, undefined, payCount);
    setPayCount(1);
  };

  const handleDeleteReminder = (remId: string) => {
    Alert.alert("Delete Reminder?", "Are you sure you want to remove this bill reminder?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          await deleteReminder(remId);
          setShowDetailsModal(false);
          setSelectedReminder(null);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        },
      },
    ]);
  };

  const paidPct = (reminders?.length || 0) > 0
    ? Math.round((paidReminders.length / (reminders?.filter(r => !r.isCompleted).length || 1)) * 100)
    : 0;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* ── HEADER ── */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Bill Reminders</Text>
          <Text style={styles.headerSub}>
            {paidReminders.length}/{paidReminders.length + pendingReminders.length} paid {isCurrentMonthSelected ? "this month" : selectedMonthLabel}
          </Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: Colors.primary, shadowColor: Colors.primary }]} onPress={() => openModal()}>
          <Bell size={20} color="#FFF" fill="#FFF" />
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scroll, { paddingBottom: TAB_BAR_HEIGHT + 80 }]}>

        {/* ── MONTH PICKER + EXPORT ── */}
        <View style={styles.monthPickerRow}>
          <TouchableOpacity onPress={() => shiftMonth(-1)} style={styles.monthArrowBtn}>
            <Text style={[styles.monthArrowTxt, { color: Colors.primary }]}>‹</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setSelectedMonth(currentMonth)} style={[styles.monthPill, { backgroundColor: `${Colors.primary}30` }]}>
            <Text style={[styles.monthPillText, { color: Colors.primary }]}>{selectedMonthLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => shiftMonth(1)} style={styles.monthArrowBtn}>
            <Text style={[styles.monthArrowTxt, { color: Colors.primary }]}>›</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          <TouchableOpacity style={styles.exportBtn} onPress={handleExportRemindersPdf}>
            <Text style={styles.exportBtnTxt}>📄</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.exportBtn} onPress={handleExportRemindersCsv}>
            <Text style={styles.exportBtnTxt}>📊</Text>
          </TouchableOpacity>
        </View>

        {/* ── UPCOMING BILL HERO CARD ── */}
        <View style={styles.heroCard}>
          <View style={styles.heroCardInner}>
            <View style={styles.heroLeft}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroLabelPill}>
                  <Text style={styles.heroLabel}>UPCOMING BILL</Text>
                </View>
                {mostUrgent && (() => {
                  const cd = getDisplayCountdown(mostUrgent);
                  const urgent = cd === "Due today" || cd.includes("Overdue");
                  return (
                    <View style={[styles.heroCountdownPill, { backgroundColor: urgent ? "#FEE2E2" : "#FEF3C7" }]}>
                      <Text style={[styles.heroCountdownTxt, { color: urgent ? "#EF4444" : "#D97706" }]}>📅 {cd}</Text>
                    </View>
                  );
                })()}
              </View>
              <Text style={styles.heroName} numberOfLines={1}>
                {mostUrgent ? `${TYPE_EMOJI[mostUrgent.type] || "📄"} ${mostUrgent.name}` : "All clear! 🎉"}
              </Text>
              <View style={styles.heroStatsRow}>
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatLabel}>DUE</Text>
                  <Text style={[styles.heroStatVal, { color: Colors.primary }]}>{currency}{formatWithCommas(totalDue)}</Text>
                </View>
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatLabel}>PAID</Text>
                  <Text style={[styles.heroStatVal, { color: "#10B981" }]}>{currency}{formatWithCommas(totalPaid)}</Text>
                </View>
              </View>
              {/* Progress bar */}
              <View style={styles.heroBarBg}>
                <View style={[styles.heroBarFill, { width: `${paidPct}%` }]} />
              </View>
              <Text style={styles.heroBarLabel}>{paidPct}% bills paid this month</Text>
            </View>
            <LottieView
              source={require("@/assets/cycle_rider.json")}
              autoPlay loop
              style={styles.heroLottie}
            />
          </View>
        </View>

        {/* ── FILTER CHIPS ── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filterContent}>
          {[{ id: "all", emoji: "📋", label: "All" }, ...BILL_TYPES].map(f => (
            <TouchableOpacity
              key={f.id}
              style={[styles.filterChip, filterType === f.id && { backgroundColor: Colors.primary }]}
              onPress={() => setFilterType(f.id as any)}
            >
              <Text style={styles.filterEmoji}>{f.emoji}</Text>
              <Text style={[styles.filterText, filterType === f.id && styles.filterTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* ── PENDING BILLS ── */}
        {filteredPending.length > 0 && (
          <>
            <Text style={styles.sectionLabel}>⏰ Upcoming · {filteredPending.length}</Text>
            {filteredPending.map(rem => (
              <BillCard
                key={rem.id}
                rem={rem}
                currency={currency}
                isPaid={false}
                countdown={getDisplayCountdown(rem)}
                onPress={() => handleCardPress(rem)}
                onMarkPaid={() => markReminderPaid(rem.id)}
                onDelete={() => handleDeleteReminder(rem.id)}
              />
            ))}
          </>
        )}

        {/* ── PAID BILLS ── */}
        {filteredPaid.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { marginTop: 16 }]}>✅ Paid · {filteredPaid.length}</Text>
            {filteredPaid.map(rem => (
              <BillCard
                key={rem.id}
                rem={rem}
                currency={currency}
                isPaid={true}
                countdown={getDisplayCountdown(rem)}
                onPress={() => handleCardPress(rem)}
                onMarkPaid={() => markReminderPaid(rem.id)}
                onDelete={() => handleDeleteReminder(rem.id)}
              />
            ))}
          </>
        )}

        {/* ── EMPTY ── */}
        {filteredPending.length === 0 && filteredPaid.length === 0 && (
          <View style={styles.empty}>
            <LottieView source={require("@/assets/smiley_emoji.json")} autoPlay loop style={styles.emptyLottie} />
            <Text style={styles.emptyTitle}>No bills yet!</Text>
            <Text style={styles.emptySubtitle}>Add your EMIs, loans and bills to track them</Text>
            <TouchableOpacity style={[styles.emptyBtn, { backgroundColor: Colors.primary, shadowColor: Colors.primary }]} onPress={() => openModal()}>
              <Text style={styles.emptyBtnText}>+ Add Bill</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* ── FAB ── */}
      <TouchableOpacity
        style={[styles.fab, { bottom: TAB_BAR_HEIGHT + 16, backgroundColor: Colors.primary, shadowColor: Colors.primary }]}
        onPress={() => openModal()}
        activeOpacity={0.85}
      >
        <Text style={styles.fabText}>＋</Text>
      </TouchableOpacity>

      {/* ── PREMIUM BILL DETAILS & TENOR FULL SCREEN MODAL ── */}
      <Modal visible={showDetailsModal} transparent={false} animationType="slide">
        {activeSelectedReminder ? (() => {
          const rem = activeSelectedReminder;
          const color = TYPE_COLOR[rem.type] || "#F472B6";
          const isPaid = rem.lastPaidMonth === currentMonth;
          const total = rem.totalMonths || 0;
          const settled = rem.paidMonths || 0;
          const remaining = Math.max(0, total - settled);
          const progressPct = total > 0 ? Math.min(Math.round((settled / total) * 100), 100) : 0;
          const totalAmount = rem.amount * total;
          const paidAmount = rem.amount * settled;
          const remainingAmount = rem.amount * remaining;

          return (
            <SafeAreaView style={styles.fullScreenReport} edges={["top", "bottom"]}>
              {/* Header */}
              <View style={styles.reportHeader}>
                <TouchableOpacity
                  onPress={() => { setShowDetailsModal(false); setSelectedReminder(null); }}
                  style={styles.reportBackBtn}
                >
                  <ChevronLeft size={22} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.reportHeaderTitle}>Bill Report</Text>
                <TouchableOpacity
                  onPress={() => {
                    setShowDetailsModal(false);
                    openModal(rem);
                  }}
                  style={styles.reportEditBtn}
                >
                  <Edit2 size={18} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              {/* Segmented Tabs */}
              <View style={styles.tabContainer}>
                <TouchableOpacity
                  style={[styles.tabButton, detailTab === "progress" && [styles.tabButtonActive, { backgroundColor: `${Colors.primary}15`, borderColor: Colors.primary }]]}
                  onPress={() => setDetailTab("progress")}
                >
                  <Calendar size={15} color={detailTab === "progress" ? Colors.primary : "rgba(255,255,255,0.6)"} />
                  <Text style={[styles.tabButtonText, detailTab === "progress" && { color: Colors.primary }]}>
                    Progress
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.tabButton, detailTab === "history" && [styles.tabButtonActive, { backgroundColor: `${Colors.primary}15`, borderColor: Colors.primary }]]}
                  onPress={() => setDetailTab("history")}
                >
                  <Clock size={15} color={detailTab === "history" ? Colors.primary : "rgba(255,255,255,0.6)"} />
                  <Text style={[styles.tabButtonText, detailTab === "history" && { color: Colors.primary }]}>
                    History
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Content */}
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.reportScrollContent}>
                {detailTab === "progress" ? (
                  // ── Tab 1: Progress Content ──
                  <View>
                    {/* Header summary inside view */}
                    <View style={styles.detailHeader}>
                      <View style={[styles.detailIconContainer, { backgroundColor: color + "15" }]}>
                        <Text style={styles.detailIcon}>{TYPE_EMOJI[rem.type] || "📄"}</Text>
                      </View>
                      <View style={{ flex: 1, marginLeft: 14 }}>
                        <Text style={styles.detailName}>{rem.name}</Text>
                        <View style={[styles.typeBadge, { alignSelf: "flex-start", backgroundColor: color + "18", marginTop: 4 }]}>
                          <Text style={[styles.typeBadgeTxt, { color }]}>{rem.type.toUpperCase()}</Text>
                        </View>
                      </View>
                    </View>

                    {/* Primary Amount Card */}
                    <View style={styles.detailAmountCard}>
                      <Text style={styles.detailAmountLabel}>Monthly Installment</Text>
                      <Text style={[styles.detailAmountValue, { color }]}>
                        {currency}{formatWithCommas(rem.amount)}
                      </Text>
                      <View style={styles.detailCycleRow}>
                        <Text style={styles.detailCycleText}>
                          📅 {rem.cycleType === "every28"
                            ? `Due every ${getIntervalDays(rem)} days`
                            : rem.cycleType === "first_friday"
                              ? `Due on the ${["first", "second", "third", "fourth", "last"][getWeekOrdinal(rem) - 1]} ${WEEKDAY_NAMES[getWeekday(rem)]} of every month`
                              : `Due on the ${rem.dueDay}th of every month`}
                        </Text>
                        {isPaid ? (
                          <View style={styles.paidBadgeContainer}>
                            <Text style={styles.paidBadgeText}>✅ Settled This Month</Text>
                          </View>
                        ) : (
                          <View style={styles.pendingBadgeContainer}>
                            <Text style={styles.pendingBadgeText}>⏰ {getDisplayCountdown(rem)}</Text>
                          </View>
                        )}
                      </View>
                    </View>

                    {/* Tenor & Dues Analytics */}
                    <Text style={styles.detailsSectionTitle}>📊 Tenor & Dues Summary</Text>
                    
                    {total > 0 ? (
                      <>
                        {/* Metric Cards Row */}
                        <View style={styles.metricsRow}>
                          <View style={styles.metricItemCard}>
                            <Text style={styles.metricItemVal}>{total}</Text>
                            <Text style={styles.metricItemLabel}>Total Dues</Text>
                          </View>
                          <View style={[styles.metricItemCard, { borderColor: "#10B98150" }]}>
                            <Text style={[styles.metricItemVal, { color: "#10B981" }]}>{settled}</Text>
                            <Text style={styles.metricItemLabel}>Settled</Text>
                          </View>
                          <View style={[styles.metricItemCard, { borderColor: "#F59E0B50" }]}>
                            <Text style={[styles.metricItemVal, { color: "#F59E0B" }]}>{remaining}</Text>
                            <Text style={styles.metricItemLabel}>Remaining</Text>
                          </View>
                        </View>

                        {/* Total Value Analytics */}
                        <View style={styles.valueAnalyticsCard}>
                          <View style={styles.valueRow}>
                            <Text style={styles.valueLabel}>Total Loan/EMI Value</Text>
                            <Text style={styles.valueVal}>{currency}{formatWithCommas(totalAmount)}</Text>
                          </View>
                          <View style={styles.valueDivider} />
                          <View style={styles.valueRow}>
                            <Text style={styles.valueLabel}>Total Paid So Far</Text>
                            <Text style={[styles.valueVal, { color: "#10B981" }]}>{currency}{formatWithCommas(paidAmount)}</Text>
                          </View>
                          <View style={styles.valueRow}>
                            <Text style={styles.valueLabel}>Outstanding Balance</Text>
                            <Text style={[styles.valueVal, { color: "#EF4444" }]}>{currency}{formatWithCommas(remainingAmount)}</Text>
                          </View>
                          {/* Progress Bar */}
                          <View style={styles.detailBarBg}>
                            <View style={[styles.detailBarFill, { width: `${progressPct}%`, backgroundColor: color }]} />
                          </View>
                          <Text style={styles.detailBarLabel}>{progressPct}% of your tenor completed</Text>
                        </View>

                        {/* Full Installments Tenor Grid/Timeline */}
                        <Text style={styles.detailsSectionTitle}>🗓 Tenor Installment Grid ({settled}/{total} months)</Text>
                        <View style={styles.tenorGrid}>
                          {Array.from({ length: total }).map((_, index) => {
                            const monthNum = index + 1;
                            const isMonthPaid = monthNum <= settled;
                            const isNextDue = monthNum === settled + 1;
                            
                            let badgeBg = "#F3F4F6";
                            let badgeBorder = "#E5E7EB";
                            let textCol = "#9CA3AF";
                            let statusSymbol = "";

                            if (isMonthPaid) {
                              badgeBg = "#ECFDF5";
                              badgeBorder = "#A7F3D0";
                              textCol = "#059669";
                              statusSymbol = "✓";
                            } else if (isNextDue) {
                              badgeBg = isPaid ? "#F3F4F6" : "#FFFBEB";
                              badgeBorder = isPaid ? "#E5E7EB" : "#FDE68A";
                              textCol = isPaid ? "#6B7280" : "#D97706";
                              statusSymbol = isPaid ? "" : "⏱";
                            }

                            return (
                              <View 
                                key={monthNum} 
                                style={[
                                  styles.tenorGridItem, 
                                  { backgroundColor: badgeBg, borderColor: badgeBorder },
                                  isNextDue && !isPaid && styles.tenorGridItemActive
                                ]}
                              >
                                <Text style={[styles.tenorGridText, { color: textCol }]}>
                                  M{monthNum}
                                </Text>
                                <Text style={[styles.tenorStatusText, { color: textCol }]}>
                                  {statusSymbol || (isMonthPaid ? "Paid" : "Due")}
                                </Text>
                              </View>
                            );
                          })}
                        </View>
                      </>
                    ) : (
                      <View style={styles.emptyTenorCard}>
                        <Text style={styles.emptyTenorTitle}>🔄 Ongoing Monthly Bill</Text>
                        <Text style={styles.emptyTenorDesc}>
                          This reminder is set up as an ongoing recurring bill without a fixed tenor (like subscriptions or utilities).
                        </Text>
                        <View style={styles.valueRow}>
                          <Text style={styles.valueLabel}>Times Settled:</Text>
                          <Text style={[styles.valueVal, { color: "#10B981" }]}>{settled} times</Text>
                        </View>
                      </View>
                    )}
                  </View>
                ) : (
                  // ── Tab 2: History Content ──
                  <View>
                    {/* Header summary inside view */}
                    <View style={styles.detailHeader}>
                      <View style={[styles.detailIconContainer, { backgroundColor: color + "15" }]}>
                        <Text style={styles.detailIcon}>{TYPE_EMOJI[rem.type] || "📄"}</Text>
                      </View>
                      <View style={{ flex: 1, marginLeft: 14 }}>
                        <Text style={styles.detailName}>{rem.name}</Text>
                        <View style={[styles.typeBadge, { alignSelf: "flex-start", backgroundColor: color + "18", marginTop: 4 }]}>
                          <Text style={[styles.typeBadgeTxt, { color }]}>{rem.type.toUpperCase()}</Text>
                        </View>
                      </View>
                    </View>

                    {/* Info summary */}
                    <View style={styles.valueAnalyticsCard}>
                      <Text style={styles.detailsSectionTitle}>🔔 Alert Configuration</Text>
                      <View style={styles.valueRow}>
                        <Text style={styles.valueLabel}>Reminder Type:</Text>
                        <View style={[styles.typeBadge, { backgroundColor: color + "18" }]}>
                          <Text style={[styles.typeBadgeTxt, { color }]}>{rem.type.toUpperCase()}</Text>
                        </View>
                      </View>
                      <View style={styles.valueDivider} />
                      <View style={styles.valueRow}>
                        <Text style={styles.valueLabel}>Alert Setting:</Text>
                        <Text style={styles.valueVal}>
                          {ALERT_OPTIONS.find(o => o.id === rem.alertType)?.label || "On Due Day"}
                        </Text>
                      </View>
                      {rem.alertType === "custom" && rem.customDate && (
                        <View style={[styles.valueRow, { marginTop: 4 }]}>
                          <Text style={styles.valueLabel}>Scheduled Time:</Text>
                          <Text style={styles.valueVal}>
                            {new Date(rem.customDate).toLocaleString(undefined, { 
                              month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' 
                            })}
                          </Text>
                        </View>
                      )}
                    </View>

                    {/* Payment History Log */}
                    <Text style={styles.detailsSectionTitle}>📜 Payment History Log</Text>
                    {rem.paymentHistory && rem.paymentHistory.length > 0 ? (
                      <View style={styles.historyCard}>
                        {rem.paymentHistory.map((h, i) => (
                          <View key={i} style={styles.historyItem}>
                            <View style={styles.historyLeft}>
                              <Text style={styles.historyDate}>
                                {new Date(h.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                              </Text>
                              <Text style={styles.historyTime}>
                                {new Date(h.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </Text>
                            </View>
                            <Text style={styles.historyAmount}>{currency}{formatWithCommas(h.amount)}</Text>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <View style={styles.emptyTenorCard}>
                        <Text style={styles.emptyTenorTitle}>No payment history yet</Text>
                        <Text style={styles.emptyTenorDesc}>
                          Payments will appear here chronologically once they are marked as paid.
                        </Text>
                      </View>
                    )}
                  </View>
                )}
              </ScrollView>

              {/* Bottom Actions */}
              <View style={styles.reportActionsContainer}>
                {!isPaid && total > 0 && remaining > 0 && (
                  <View style={styles.payCountRow}>
                    <Text style={styles.payCountLabel}>Pay together:</Text>
                    {[1, 2, 3, 4].filter(n => n <= remaining).map(n => {
                      const active = payCount === n;
                      return (
                        <TouchableOpacity
                          key={n}
                          style={[styles.payCountChip, active && { backgroundColor: color, borderColor: color }]}
                          onPress={() => setPayCount(n)}
                        >
                          <Text style={[styles.payCountTxt, active && { color: "#FFF" }]}>
                            {n} EMI{n > 1 ? "s" : ""}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
                <View style={styles.reportActionsBtns}>
                  <TouchableOpacity
                    style={[styles.reportActionBtn, styles.reportDeleteBtn]}
                    onPress={() => handleDeleteReminder(rem.id)}
                  >
                    <Trash2 size={16} color="#EF4444" />
                    <Text style={styles.reportDeleteBtnTxt}>Delete</Text>
                  </TouchableOpacity>

                  {!isPaid && (
                    <TouchableOpacity
                      style={[styles.reportActionBtn, styles.reportPayBtn, { backgroundColor: color }]}
                      onPress={() => handleMarkPaidInDetails(rem.id)}
                    >
                      <Check size={16} color="#FFF" />
                      <Text style={styles.reportPayBtnTxt}>
                        {payCount > 1 ? `Mark Paid (${payCount} EMIs)` : "Mark Paid"}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </SafeAreaView>
          );
        })() : null}
      </Modal>

      {/* ── ADD / EDIT MODAL ── */}
      <Modal visible={showModal} transparent={false} animationType="slide">
        <SafeAreaView style={styles.fullScreenContainer} edges={["top", "bottom"]}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.fullScreenContent} showsVerticalScrollIndicator={false}>

              <View style={styles.sheetTitleRow}>
                <Text style={styles.sheetTitle}>{editingId ? "✏️ Edit Bill" : "🔔 New Bill Reminder"}</Text>
                <TouchableOpacity onPress={() => setShowModal(false)} style={styles.sheetClose}>
                  <Text style={styles.sheetCloseTxt}>✕</Text>
                </TouchableOpacity>
              </View>

              {/* Bill Name */}
              <Text style={styles.formLabel}>📝 Bill Name</Text>
              <TextInput
                style={styles.formInput}
                placeholder="e.g. Home Loan, Netflix, HDFC EMI"
                placeholderTextColor="#8E8E93"
                value={name}
                onChangeText={setName}
                autoFocus
              />

              {/* Quick suggestions */}
              <Text style={styles.formLabel}>💡 Suggestions</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }} contentContainerStyle={{ gap: 8 }}>
                {BILL_SUGGESTIONS.map(s => (
                  <TouchableOpacity
                    key={s.name}
                    style={styles.suggestChip}
                    onPress={() => { setName(s.name); setType(s.type as any); setDueDay(s.dueDay); }}
                  >
                    <Text style={styles.suggestChipTxt}>{s.emoji} {s.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Amount */}
              <Text style={styles.formLabel}>💰 Amount</Text>
              <TextInput
                style={styles.formInput}
                placeholder={`${currency}0.00`}
                placeholderTextColor="#8E8E93"
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={t => setAmount(formatInputWithCommas(t))}
              />

              {/* Bill Type */}
              <Text style={styles.formLabel}>📂 Type</Text>
              <View style={styles.typeRow}>
                {BILL_TYPES.map(t => (
                  <TouchableOpacity
                    key={t.id}
                    style={[styles.typeChip, type === t.id && { backgroundColor: t.color + "32", borderColor: t.color, borderWidth: 1.5 }]}
                    onPress={() => setType(t.id as any)}
                  >
                    <Text style={styles.typeEmoji}>{t.emoji}</Text>
                    <Text style={[styles.typeText, type === t.id && { color: t.color }]}>{t.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Repeat Cycle */}
              <Text style={styles.formLabel}>🔁 Repeat Cycle</Text>
              <View style={styles.alertRow}>
                {([
                  { id: "monthly", label: "Monthly (Day)" },
                  { id: "every28", label: "Every N Days" },
                  { id: "first_friday", label: "Monthly Weekday" },
                ] as const).map(opt => {
                  const active = cycleType === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[styles.alertChip, active && { backgroundColor: `${Colors.primary}30`, borderColor: Colors.primary }]}
                      onPress={() => setCycleType(opt.id as ReminderCycle)}
                    >
                      <Text style={[styles.alertText, active && { color: Colors.primary }]}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {cycleType === "monthly" && (
                <>
                  <Text style={styles.formLabel}>📅 Due Day of Month (1–31)</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="e.g. 5"
                    placeholderTextColor="#8E8E93"
                    keyboardType="number-pad"
                    value={dueDay}
                    onChangeText={setDueDay}
                  />
                </>
              )}

              {cycleType === "every28" && (
                <>
                  <Text style={styles.formLabel}>🔢 Repeat Every (Days)</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="e.g. 7, 14, 28"
                    placeholderTextColor="#8E8E93"
                    keyboardType="number-pad"
                    value={intervalDays}
                    onChangeText={setIntervalDays}
                  />
                  <Text style={styles.formLabel}>📅 Cycle Start Date</Text>
                  <View style={styles.dateRow}>
                    <TouchableOpacity style={styles.datePill} onPress={() => setShowCycleStart(true)}>
                      <Text style={styles.datePillTxt}>📅 {cycleStartDate.toLocaleDateString()}</Text>
                    </TouchableOpacity>
                  </View>
                  {showCycleStart && (
                    <DateTimePicker value={cycleStartDate} mode="date"
                      display={Platform.OS === "ios" ? "inline" : "default"}
                      onChange={(_, d) => { setShowCycleStart(false); if (d) setCycleStartDate(d); }} />
                  )}
                  <Text style={styles.cycleHint}>Next due date repeats every {intervalDays || "28"} days from this date.</Text>
                </>
              )}

              {cycleType === "first_friday" && (
                <>
                  <Text style={styles.formLabel}>📅 Which Week?</Text>
                  <View style={styles.alertRow}>
                    {([
                      { id: 1, label: "1st" },
                      { id: 2, label: "2nd" },
                      { id: 3, label: "3rd" },
                      { id: 4, label: "4th" },
                      { id: 5, label: "Last" },
                    ]).map(opt => {
                      const active = weekOrdinal === opt.id;
                      return (
                        <TouchableOpacity
                          key={opt.id}
                          style={[styles.alertChip, active && { backgroundColor: `${Colors.primary}30`, borderColor: Colors.primary }]}
                          onPress={() => setWeekOrdinal(opt.id)}
                        >
                          <Text style={[styles.alertText, active && { color: Colors.primary }]}>{opt.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.formLabel}>📆 Day of Week</Text>
                  <View style={styles.alertRow}>
                    {WEEKDAY_NAMES.map((dayName, idx) => {
                      const active = weekday === idx;
                      return (
                        <TouchableOpacity
                          key={dayName}
                          style={[styles.alertChip, active && { backgroundColor: `${Colors.primary}30`, borderColor: Colors.primary }]}
                          onPress={() => setWeekday(idx)}
                        >
                          <Text style={[styles.alertText, active && { color: Colors.primary }]}>{dayName.slice(0, 3)}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={styles.cycleHintCard}>
                    <Text style={styles.cycleHint}>
                      📅 Due on the {["First", "Second", "Third", "Fourth", "Last"][weekOrdinal - 1]} {WEEKDAY_NAMES[weekday]} of every month.
                    </Text>
                  </View>
                </>
              )}

              {/* Alerts */}
              <Text style={styles.formLabel}>⏰ Set Reminder Alert</Text>
              <View style={styles.alertRow}>
                {([
                  { id: "on_day", label: "On Due Day (9 AM)" },
                  { id: "2_days_before", label: "2 Days Before (9 AM)" },
                  { id: "both", label: "Both Alerts" },
                  { id: "custom", label: "Custom Date" },
                  { id: "none", label: "No Alert" },
                ] as const).map(opt => {
                  const active = alertType === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[styles.alertChip, active && { backgroundColor: `${Colors.primary}30`, borderColor: Colors.primary }]}
                      onPress={() => setAlertType(opt.id as any)}
                    >
                      <Text style={[styles.alertText, active && { color: Colors.primary }]}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {alertType === "custom" && (
                <>
                  <View style={styles.dateRow}>
                    <TouchableOpacity style={styles.datePill} onPress={() => setShowDate(true)}>
                      <Text style={styles.datePillTxt}>📅 {date.toLocaleDateString()}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.datePill} onPress={() => setShowTime(true)}>
                      <Text style={styles.datePillTxt}>🕐 {date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text>
                    </TouchableOpacity>
                  </View>
                  {showDate && (
                    <DateTimePicker value={date} mode="date"
                      display={Platform.OS === "ios" ? "inline" : "default"}
                      onChange={(_, d) => { setShowDate(false); if (d) setDate(d); }} />
                  )}
                  {showTime && (
                    <DateTimePicker value={date} mode="time"
                      display={Platform.OS === "ios" ? "inline" : "default"}
                      onChange={(_, d) => { setShowTime(false); if (d) setDate(d); }} />
                  )}
                </>
              )}

              {/* Tenor / Installments Setup */}
              {(type === "emi" || type === "loan") && (
                <>
                  <View style={styles.divider} />
                  <View style={{ marginBottom: 12 }}>
                    <Text style={{ fontSize: 14, fontWeight: "800", color: "#FFFFFF" }}>🗓️ Tenor / Installments</Text>
                    <Text style={{ fontSize: 11, color: "#9CA3AF", fontWeight: "600", marginTop: 2 }}>For loans, insurance, EMIs with fixed end dates</Text>
                  </View>

                  <Text style={styles.formLabel}>🔢 Total Installments (Months)</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="e.g. 12, 24, 36"
                    placeholderTextColor="#8E8E93"
                    keyboardType="number-pad"
                    value={totalMonths}
                    onChangeText={setTotalMonths}
                  />

                  <Text style={styles.formLabel}>✅ Already Settled (Months)</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="e.g. 0, 3, 5"
                    placeholderTextColor="#8E8E93"
                    keyboardType="number-pad"
                    value={paidMonthsInput}
                    onChangeText={setPaidMonthsInput}
                  />

                  <Text style={styles.formLabel}>📅 First Installment Due Date</Text>
                  <View style={{ flexDirection: "row", gap: 10, marginBottom: 16 }}>
                    <TouchableOpacity style={styles.datePill} onPress={() => setShowDate(true)}>
                      <Text style={styles.datePillTxt}>📅 {date.toLocaleDateString()}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.datePill} onPress={() => setShowTime(true)}>
                      <Text style={styles.datePillTxt}>🕐 {date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text>
                    </TouchableOpacity>
                  </View>

                  {showDate && (
                    <DateTimePicker value={date} mode="date"
                      display={Platform.OS === "ios" ? "inline" : "default"}
                      onChange={(_, d) => { setShowDate(false); if (d) setDate(d); }} />
                  )}
                  {showTime && (
                    <DateTimePicker value={date} mode="time"
                      display={Platform.OS === "ios" ? "inline" : "default"}
                      onChange={(_, d) => { setShowTime(false); if (d) setDate(d); }} />
                  )}
                </>
              )}

              {/* Save */}
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: Colors.primary, shadowColor: Colors.primary }, (!name || !amount || (cycleType === "monthly" && !dueDay) || isSubmitting) && { opacity: 0.5 }]}
                onPress={handleSave}
                disabled={!name || !amount || (cycleType === "monthly" && !dueDay) || isSubmitting}
              >
                <Text style={styles.saveBtnTxt}>
                  {isSubmitting ? "Saving…" : editingId ? "Update Bill" : "Add Bill Reminder"}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ── Bill Card ───────────────────────────────────────────────────────────────
function BillCard({ rem, currency, isPaid, countdown, onPress, onMarkPaid, onDelete }: {
  rem: Reminder; currency: string; isPaid: boolean;
  countdown: string; onPress: () => void; onMarkPaid: () => void;
  onDelete: () => void;
}) {
  const color = TYPE_COLOR[rem.type] || "#F472B6";
  const isOverdue = !isPaid && (countdown === "Due today" || countdown.includes("Overdue"));
  const progressPct = rem.totalMonths && rem.paidMonths
    ? Math.min(Math.round((rem.paidMonths / rem.totalMonths) * 100), 100) : 0;

  return (
    <TouchableOpacity style={[styles.card, isPaid && styles.cardPaid, isOverdue && styles.cardOverdue]} onPress={onPress} activeOpacity={0.8}>
      {/* Left color bar */}
      <View style={[styles.cardBar, { backgroundColor: isPaid ? "#10B981" : color }]} />

      {/* Main container wrapping top info and bottom actions */}
      <View style={styles.cardMain}>
        {/* Top Info Row */}
        <View style={styles.cardInfoRow}>
          {/* Emoji icon */}
          <View style={[styles.cardIcon, { backgroundColor: isPaid ? "#F0FDF4" : color + "15" }]}>
            <Text style={styles.cardIconText}>{TYPE_EMOJI[rem.type] || "📄"}</Text>
          </View>

          {/* Content */}
          <View style={styles.cardContent}>
            <View style={styles.cardTopRow}>
              <Text style={[styles.cardName, isPaid && styles.cardNamePaid]} numberOfLines={1}>{rem.name}</Text>
              <View style={[styles.typeBadge, { backgroundColor: color + "18" }]}>
                <Text style={[styles.typeBadgeTxt, { color }]}>{rem.type.toUpperCase()}</Text>
              </View>
            </View>
            <View style={styles.cardAmountRow}>
              <Text style={[styles.cardAmount, { color: isPaid ? "#10B981" : color }]}>
                {currency}{formatWithCommas(rem.amount)}
              </Text>
              {countdown ? (
                <Text
                  style={[
                    styles.cardCountdown,
                    isPaid ? { color: "#10B981" } : isOverdue ? { color: "#EF4444" } : { color: "#F59E0B" }
                  ]}
                  numberOfLines={1}
                >
                  {isPaid ? `Next: ${countdown}` : `⏰ ${countdown}`}
                </Text>
              ) : null}
            </View>
            <Text style={styles.cardDueDay} numberOfLines={1}>📅 {getCycleLabel(rem)}</Text>
            {/* EMI progress bar */}
            {rem.totalMonths && rem.totalMonths > 0 && (
              <View style={styles.emiRow}>
                <View style={styles.emiBarBg}>
                  <View style={[styles.emiBarFill, { width: `${progressPct}%`, backgroundColor: isPaid ? "#10B981" : color }]} />
                </View>
                <Text style={styles.emiText}>{rem.paidMonths || 0}/{rem.totalMonths} mo</Text>
              </View>
            )}
          </View>
        </View>

        {/* Bottom Actions Row — solid buttons */}
        <View style={styles.cardActionsRow}>
          <TouchableOpacity
            style={[styles.cardActionBtn, { backgroundColor: "#6366F1" }]}
            onPress={(e) => { e.stopPropagation(); onPress(); }}
          >
            <Eye size={12} color="#FFF" />
            <Text style={[styles.cardActionBtnTxt, { color: "#FFF" }]}>Progress</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.cardActionBtn, { backgroundColor: "#EF4444" }]}
            onPress={(e) => { e.stopPropagation(); onDelete(); }}
          >
            <Trash2 size={12} color="#FFF" />
            <Text style={[styles.cardActionBtnTxt, { color: "#FFF" }]}>Delete</Text>
          </TouchableOpacity>

          {!isPaid && (
            <TouchableOpacity
              style={[styles.cardActionBtn, { backgroundColor: color }]}
              onPress={(e) => { e.stopPropagation(); onMarkPaid(); }}
            >
              <Check size={12} color="#FFF" />
              <Text style={[styles.cardActionBtnTxt, { color: "#FFF" }]}>Pay</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#34343B" },
  fullScreenContainer: { flex: 1, backgroundColor: "#34343B" },
  fullScreenContent: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 34 },

  // Header
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10,
  },
  headerTitle: { fontSize: 26, fontWeight: "900", color: "#FFFFFF", letterSpacing: -0.5 },
  headerSub: { fontSize: 13, color: "#9CA3AF", marginTop: 2 },
  addBtn: {
    width: 42, height: 42, borderRadius: 21,
    alignItems: "center", justifyContent: "center",
  },
  addBtnText: { color: "#FFF", fontSize: 22, lineHeight: 26 },

  scroll: { paddingHorizontal: 20 },

  // Month picker + export row
  monthPickerRow: {
    flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12,
  },
  monthArrowBtn: {
    width: 34, height: 34, borderRadius: 17,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "#3F3F47",
  },
  monthArrowTxt: { fontSize: 20, fontWeight: "700", lineHeight: 24, marginTop: -2 },
  monthPill: {
    paddingHorizontal: 16, height: 34, borderRadius: 17,
    alignItems: "center", justifyContent: "center",
  },
  monthPillText: { fontSize: 13, fontWeight: "800" },
  exportBtn: {
    width: 34, height: 34, borderRadius: 17,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "#3F3F47",
  },
  exportBtnTxt: { fontSize: 15 },

  // Upcoming bill hero card (white, compact, iOS smooth curve)
  heroCard: {
    backgroundColor: "#FFFFFF", borderRadius: 26, padding: 14, marginBottom: 12,
    shadowColor: "#000", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.07, shadowRadius: 18, elevation: 3,
    overflow: "hidden",
  },
  heroCardInner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroLeft: { flex: 1, paddingRight: 6 },
  heroTopRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  heroLabelPill: {
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
    backgroundColor: "#F3F4F6",
  },
  heroLabel: { fontSize: 9, fontWeight: "800", color: "#6B7280", letterSpacing: 0.8 },
  heroCountdownPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  heroCountdownTxt: { fontSize: 10, fontWeight: "800" },
  heroName: { fontSize: 16, fontWeight: "900", color: "#171717", marginBottom: 8, letterSpacing: -0.3 },
  heroStatsRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  heroStat: {
    flex: 1, alignItems: "flex-start", backgroundColor: "#F8FAFC",
    borderRadius: 12, paddingVertical: 6, paddingHorizontal: 9,
    borderWidth: 1, borderColor: "#F1F5F9",
  },
  heroStatVal: { fontSize: 14, fontWeight: "900" },
  heroStatLabel: { fontSize: 9, color: "#6B7280", fontWeight: "700", letterSpacing: 0.4, marginBottom: 1 },
  heroBarBg: { height: 6, backgroundColor: "#F3F4F6", borderRadius: 4, overflow: "hidden", marginBottom: 4 },
  heroBarFill: { height: 6, backgroundColor: "#10B981", borderRadius: 4 },
  heroBarLabel: { fontSize: 10, color: "#6B7280", fontWeight: "600" },
  heroLottie: { width: 58, height: 58 },

  // Filters
  filterScroll: { marginBottom: 14, marginHorizontal: -20 },
  filterContent: { paddingHorizontal: 20, gap: 8 },
  filterChip: {
    flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20,
    backgroundColor: "#FFF",
    shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1,
  },
  filterChipActive: {},
  filterEmoji: { fontSize: 15 },
  filterText: { fontSize: 13, fontWeight: "700", color: "#6B7280" },
  filterTextActive: { color: "#FFF" },

  // Section labels
  sectionLabel: { fontSize: 13, fontWeight: "700", color: "#6B7280", marginBottom: 8 },

  // Bill card
  card: {
    backgroundColor: "#FFF", borderRadius: 20, marginBottom: 8,
    flexDirection: "row", alignItems: "center", overflow: "hidden",
    shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
  },
  cardPaid: { opacity: 0.75 },
  cardOverdue: { borderWidth: 1.5, borderColor: "#FEE2E2" },
  cardBar: { width: 4, alignSelf: "stretch" },
  cardMain: { flex: 1, flexDirection: "column" },
  cardInfoRow: { flexDirection: "row", alignItems: "center" },
  cardIcon: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: "center", justifyContent: "center", margin: 9,
  },
  cardIconText: { fontSize: 18 },
  cardContent: { flex: 1, paddingVertical: 8, paddingRight: 8 },
  cardTopRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 },
  cardName: { flex: 1, fontSize: 14, fontWeight: "800", color: "#171717" },
  cardNamePaid: { textDecorationLine: "line-through", color: "#9CA3AF" },
  typeBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  typeBadgeTxt: { fontSize: 9, fontWeight: "800", letterSpacing: 0.5 },
  cardAmountRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 1 },
  cardAmount: { fontSize: 15, fontWeight: "900", letterSpacing: -0.3 },
  cardMetaRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  cardDueDay: { fontSize: 10, color: "#9CA3AF", fontWeight: "600" },
  cardCountdown: { fontSize: 10, color: "#F59E0B", fontWeight: "700" },
  cardPaidBadge: { fontSize: 10, color: "#10B981", fontWeight: "700" },
  emiRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 5 },
  emiBarBg: { flex: 1, height: 4, backgroundColor: "#F3F4F6", borderRadius: 3, overflow: "hidden" },
  emiBarFill: { height: 4, borderRadius: 3 },
  emiText: { fontSize: 10, color: "#9CA3AF", fontWeight: "600" },
  markBtn: {
    borderWidth: 1.5, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 8, marginRight: 12,
  },
  markBtnTxt: { fontSize: 12, fontWeight: "800" },

  cardActionsRow: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 9,
    paddingBottom: 8,
    paddingTop: 0,
  },
  cardActionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 6,
    borderRadius: 14,
  },
  cardActionBtnTxt: {
    fontSize: 11,
    fontWeight: "800",
  },

  // Empty
  empty: { alignItems: "center", paddingTop: 20 },
  emptyLottie: { width: 180, height: 180 },
  emptyTitle: { fontSize: 20, fontWeight: "800", color: "#171717", marginBottom: 6 },
  emptySubtitle: { fontSize: 13, color: "#9CA3AF", textAlign: "center", marginBottom: 24, paddingHorizontal: 30 },
  emptyBtn: {
    paddingHorizontal: 28, paddingVertical: 14, borderRadius: 20,
    shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 4,
  },
  emptyBtnText: { color: "#FFF", fontWeight: "800", fontSize: 15 },

  // FAB
  fab: {
    position: "absolute", right: 24, width: 58, height: 58, borderRadius: 29,
    alignItems: "center", justifyContent: "center",
    shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 14, elevation: 10,
  },
  fabText: { fontSize: 28, color: "#FFF", lineHeight: 34 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: "#FFF", borderTopLeftRadius: 32, borderTopRightRadius: 32,
    maxHeight: "92%", paddingBottom: Platform.OS === "ios" ? 40 : 24,
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#E5E7EB", alignSelf: "center", marginTop: 12, marginBottom: 4 },
  sheetContent: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 },
  sheetTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 18 },
  sheetTitle: { fontSize: 19, fontWeight: "900", color: "#FFFFFF", letterSpacing: -0.3 },
  sheetClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  sheetCloseTxt: { fontSize: 14, color: "#FFFFFF", fontWeight: "700" },

  formLabel: { fontSize: 13, fontWeight: "700", color: "rgba(255,255,255,0.8)", marginBottom: 8 },
  formInput: {
    backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 18, padding: 15,
    fontSize: 15, color: "#FFFFFF", fontWeight: "600", marginBottom: 16,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.14)",
  },

  suggestChip: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)",
  },
  suggestChipTxt: { fontSize: 12, fontWeight: "700", color: "#E5E7EB" },
  cycleHint: { fontSize: 12, color: "#9CA3AF", fontWeight: "600", marginBottom: 16, marginTop: -6 },
  cycleHintCard: {
    backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 16, padding: 12,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", marginBottom: 16,
  },

  typeRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  typeChip: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    paddingVertical: 12, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.14)",
  },
  typeEmoji: { fontSize: 18 },
  typeText: { fontSize: 13, fontWeight: "700", color: "#CBD5E1" },

  alertRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  alertChip: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.14)",
  },
  alertChipActive: {},
  alertText: { fontSize: 12, fontWeight: "700", color: "#CBD5E1" },
  alertTextActive: { color: "#FFFFFF" },

  dateRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
  datePill: {
    flex: 1, backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 16, paddingVertical: 12,
    alignItems: "center", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.14)",
  },
  datePillTxt: { fontSize: 13, fontWeight: "700", color: "#FFFFFF" },
  divider: { height: 1, backgroundColor: "rgba(255,255,255,0.1)", marginVertical: 16 },

  saveBtn: {
    borderRadius: 26, paddingVertical: 17, alignItems: "center",
    shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 14, elevation: 5,
    marginTop: 8,
  },
  saveBtnTxt: { color: "#FFF", fontSize: 16, fontWeight: "800" },

  // Full Screen Report Styles
  fullScreenReport: { flex: 1, backgroundColor: "#34343B" },
  reportHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: "#34343B",
  },
  reportBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  reportEditBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  reportHeaderTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: -0.3,
  },
  tabContainer: {
    flexDirection: "row",
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: "#34343B",
    gap: 10,
  },
  tabButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.15)",
  },
  tabButtonActive: {},
  tabButtonText: { fontSize: 13, fontWeight: "800", color: "rgba(255,255,255,0.6)" },
  tabButtonTextActive: {},
  reportScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 160,
  },
  reportActionsContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: "#34343B",
    borderTopWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
  reportActionsBtns: {
    flexDirection: "row",
    gap: 12,
  },
  payCountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  payCountLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "rgba(255,255,255,0.7)",
  },
  payCountChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.18)",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  payCountTxt: {
    fontSize: 12,
    fontWeight: "800",
    color: "rgba(255,255,255,0.7)",
  },
  reportActionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  reportDeleteBtn: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FEE2E2",
  },
  reportDeleteBtnTxt: {
    fontSize: 14,
    fontWeight: "800",
    color: "#EF4444",
  },
  reportPayBtn: {
    borderColor: "transparent",
  },
  reportPayBtnTxt: {
    fontSize: 14,
    fontWeight: "800",
    color: "#FFF",
  },

  // Redesigned Detail Screen Specific Styles
  detailHeader: { flexDirection: "row", alignItems: "center", marginBottom: 18 },
  detailIconContainer: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  detailIcon: { fontSize: 24 },
  detailName: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", letterSpacing: -0.5 },
  detailAmountCard: { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 20, padding: 18, marginBottom: 20, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" },
  detailAmountLabel: { fontSize: 12, color: "rgba(255,255,255,0.6)", fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  detailAmountValue: { fontSize: 32, fontWeight: "900", marginVertical: 6, letterSpacing: -1 },
  detailCycleRow: { marginTop: 4, gap: 6 },
  detailCycleText: { fontSize: 13, color: "rgba(255,255,255,0.75)", fontWeight: "600" },
  paidBadgeContainer: { backgroundColor: "#ECFDF5", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, alignSelf: "flex-start", marginTop: 4 },
  paidBadgeText: { color: "#059669", fontSize: 11, fontWeight: "800" },
  pendingBadgeContainer: { backgroundColor: "#FFFBEB", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, alignSelf: "flex-start", marginTop: 4 },
  pendingBadgeText: { color: "#D97706", fontSize: 11, fontWeight: "800" },
  detailsSectionTitle: { fontSize: 15, fontWeight: "800", color: "#FFFFFF", marginTop: 12, marginBottom: 10, letterSpacing: -0.2 },
  emptyTenorCard: { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 20, padding: 16, marginBottom: 16, borderStyle: "dashed", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.25)" },
  emptyTenorTitle: { fontSize: 14, fontWeight: "800", color: "#FFFFFF", marginBottom: 4 },
  emptyTenorDesc: { fontSize: 12, color: "rgba(255,255,255,0.6)", lineHeight: 18, marginBottom: 12 },
  metricsRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
  metricItemCard: { flex: 1, backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 16, padding: 12, alignItems: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" },
  metricItemVal: { fontSize: 20, fontWeight: "900", color: "#FFFFFF" },
  metricItemLabel: { fontSize: 11, color: "rgba(255,255,255,0.6)", fontWeight: "600", marginTop: 2 },
  valueAnalyticsCard: { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 20, padding: 16, marginBottom: 20, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" },
  valueRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginVertical: 4 },
  valueLabel: { fontSize: 13, color: "rgba(255,255,255,0.6)", fontWeight: "600" },
  valueVal: { fontSize: 14, color: "#FFFFFF", fontWeight: "800" },
  valueDivider: { height: 1, backgroundColor: "rgba(255,255,255,0.15)", marginVertical: 8 },
  detailBarBg: { height: 8, backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 4, overflow: "hidden", marginTop: 14, marginBottom: 6 },
  detailBarFill: { height: 8, borderRadius: 4 },
  detailBarLabel: { fontSize: 11, color: "rgba(255,255,255,0.6)", fontWeight: "600" },
  tenorGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 20 },
  tenorGridItem: { width: (width - 48 - 30) / 5, height: 48, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  tenorGridItemActive: { borderWidth: 1.5, shadowColor: "#F59E0B", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 1 },
  tenorGridText: { fontSize: 12, fontWeight: "800" },
  tenorStatusText: { fontSize: 8, fontWeight: "700", marginTop: 1 },
  historyCard: { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 18, padding: 12, marginBottom: 20, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" },
  historyItem: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.12)" },
  historyLeft: { gap: 2 },
  historyDate: { fontSize: 13, color: "#FFFFFF", fontWeight: "700" },
  historyTime: { fontSize: 10, color: "rgba(255,255,255,0.5)", fontWeight: "600" },
  historyAmount: { fontSize: 14, color: "#10B981", fontWeight: "800" },
  detailActionsRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  detailActionBtn: { flex: 1, paddingVertical: 14, borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  editActionBtn: { backgroundColor: "#FFF", borderColor: "#CBD5E1" },
  editActionTxt: { fontSize: 14, fontWeight: "700", color: "#475569" },
  deleteActionBtn: { backgroundColor: "#FEF2F2", borderColor: "#FEE2E2" },
  deleteActionTxt: { fontSize: 14, fontWeight: "700", color: "#EF4444" },
  detailPayBtn: { paddingVertical: 16, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  detailPayBtnTxt: { color: "#FFF", fontSize: 15, fontWeight: "800" },
});

