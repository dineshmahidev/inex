import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useDatabase } from "@/hooks/useDatabase";
import { CheckSquare, Sparkles, FileText, Mic, Bell, Wallet, ChevronRight, Settings, Star } from "lucide-react-native";
import { shadows } from "@/constants/shadows";
import { radius } from "@/constants/radius";
import { spacing, layout } from "@/constants/spacing";

const TOOLS = [
  { id: "todo", title: "To-Do List", subtitle: "Plan & manage tasks", icon: CheckSquare, color: "#E84AAE", route: "/(tabs)/todo?from=tools" },
  { id: "manifestation", title: "Manifestation", subtitle: "Speak your dreams", icon: Star, color: "#A855F7", route: "/manifestation" },
  { id: "notes", title: "Sticky Notes", subtitle: "Write thoughts", icon: FileText, color: "#6366F1", route: "/notes" },
  { id: "voice", title: "Voice Notes", subtitle: "Record memos", icon: Mic, color: "#10B981", route: "/voice-notes" },
  { id: "reminders", title: "Bill Reminder", subtitle: "Never miss a bill", icon: Bell, color: "#F59E0B", route: "/(tabs)/reminders" },
  { id: "income", title: "Income & Expense", subtitle: "Track money", icon: Wallet, color: "#059669", route: "/(tabs)/history" },
];

export default function ToolsScreen() {
  const router = useRouter();
  const { Colors } = useDatabase();

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View>
              <Text style={styles.eyebrow}>TRACKSY</Text>
              <Text style={styles.headerTitle}>Tools</Text>
            </View>
            <TouchableOpacity style={styles.headerIconBtn} activeOpacity={0.7}>
              <Settings size={22} color="rgba(255,255,255,0.8)" />
            </TouchableOpacity>
          </View>
          <Text style={styles.headerSub}>Everything you need</Text>
        </View>

        <View style={styles.list}>
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <TouchableOpacity
                key={tool.id}
                style={styles.card}
                onPress={() => router.push(tool.route as any)}
                activeOpacity={0.85}
              >
                <View style={[styles.iconWrap, { backgroundColor: tool.color }]}>
                  <Icon size={22} color="#FFF" strokeWidth={2} />
                </View>
                <View style={styles.cardText}>
                  <Text style={[styles.toolTitle, { color: "#FFFFFF" }]}>{tool.title}</Text>
                  <Text style={[styles.toolSub, { color: "rgba(255,255,255,0.6)" }]}>{tool.subtitle}</Text>
                </View>

              </TouchableOpacity>
            );
          })}
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#34343B" },
  scroll: { paddingHorizontal: layout.screenX, paddingTop: spacing.sm },

  header: { paddingTop: spacing.xs, paddingBottom: spacing.lg, gap: 2 },
  headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerIconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  eyebrow: { fontFamily: "PlusJakartaSans_700Bold", fontSize: 10, letterSpacing: 2, color: "rgba(255,255,255,0.5)" },
  headerTitle: { fontSize: 30, fontWeight: "900", color: "#FFFFFF", letterSpacing: -0.5 },
  headerSub: { fontSize: 14, color: "rgba(255,255,255,0.6)", fontWeight: "600", marginTop: 2 },

  list: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "space-between" },
  card: {
    width: "48%",
    flexDirection: "column",
    alignItems: "center",
    backgroundColor: "#34343B",
    borderRadius: 12,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
  },
  cardText: { alignItems: "center" },
  toolTitle: { fontSize: 15, fontWeight: "800", marginBottom: 2, textAlign: "center" },
  toolSub: { fontSize: 12, fontWeight: "600", textAlign: "center" },
});
