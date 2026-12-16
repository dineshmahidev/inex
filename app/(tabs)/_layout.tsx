import { useDatabase } from "@/hooks/useDatabase";
import * as Haptics from "expo-haptics";
import { Tabs, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useEffect, useRef } from "react";
import {
  Animated,
  Dimensions,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

const TABS = [
  { name: "index",     label: "Home",     iconActive: "home",            iconInactive: "home-outline" },
  { name: "progress",  label: "Progress", iconActive: "trending-up",      iconInactive: "trending-up-outline" },
  { name: "placeholder", label: "",      iconActive: null,             iconInactive: null }, // Center Placeholder for FAB
  { name: "tools",     label: "Tools",    iconActive: "build",           iconInactive: "build-outline" },
  { name: "profile",   label: "Profile",  iconActive: "person",          iconInactive: "person-outline" },
];

// Design-system stage colours for the tab bar.
const STAGE_BG = "#34343B";
const INACTIVE_ICON = "rgba(255,255,255,0.55)";

// ─── Individual Tab Item ──────────────────────────────────────────────────────
function TabItem({
  tab,
  index,
  activeIndex,
  Colors,
  onPress,
}: {
  tab: typeof TABS[0];
  index: number;
  activeIndex: number;
  Colors: any;
  onPress: () => void;
}) {
  const focused = activeIndex === index;
  const scale = useRef(new Animated.Value(1)).current;
  const bgScale = useRef(new Animated.Value(focused ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: focused ? 1.15 : 1,
        useNativeDriver: true,
        friction: 5,
        tension: 120,
      }),
      Animated.spring(bgScale, {
        toValue: focused ? 1 : 0,
        useNativeDriver: true,
        friction: 6,
        tension: 120,
      }),
    ]).start();
  }, [focused]);

  if (!tab.iconActive) {
    return <View style={styles.tabItem} pointerEvents="none" />;
  }

  const iconColor = focused ? Colors.primary : INACTIVE_ICON;
  const iconName = focused ? tab.iconActive : tab.iconInactive;

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={onPress}
      style={styles.tabItem}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons name={iconName as any} size={24} color={iconColor} />
      </Animated.View>
    </TouchableOpacity>
  );
}

// ─── Custom Tab Bar ───────────────────────────────────────────────────────────
function CustomTabBar(props: any) {
  const { state, navigation, Colors, insets, navigateToTab } = props;
  const router = useRouter();
  const translateY = useRef(new Animated.Value(100)).current;

  useEffect(() => {
    Animated.spring(translateY, {
      toValue: 0,
      useNativeDriver: true,
      friction: 8,
      tension: 60,
    }).start();
  }, []);

  // Map state route index to visual tab index (skipping the middle placeholder)
  const indexMap = [0, 1, 3, 4, -1];
  const activeTabBarIndex = indexMap[state.index];

  return (
    <Animated.View
      style={[
        styles.tabBarOuter,
        {
          height: 64 + insets.bottom,
          paddingBottom: insets.bottom,
          backgroundColor: STAGE_BG,
          transform: [{ translateY }],
        },
      ]}
    >
      {TABS.map((tab, index) => {
        if (tab.name === "placeholder") {
          return (
            <TouchableOpacity
              key="placeholder"
              activeOpacity={0.85}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                const todoRoute = state.routes.find((r: any) => r.name === "todo");
                if (todoRoute && navigation) {
                  navigation.navigate("todo");
                } else {
                  router.push("/(tabs)/todo");
                }
              }}
              style={styles.tabItem}
            >
              <Ionicons name="checkmark-done" size={24} color={state.routes[state.index]?.name === "todo" ? Colors.primary : INACTIVE_ICON} />
            </TouchableOpacity>
          );
        }

        const routeIndex = index < 2 ? index : index - 1;

        return (
          <TabItem
            key={tab.name}
            tab={tab}
            index={index}
            activeIndex={activeTabBarIndex}
            Colors={Colors}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              const event = navigation?.emit?.({
                type: "tabPress",
                target: state.routes[routeIndex]?.key,
                canPreventDefault: true,
              }) ?? { defaultPrevented: false };
              if (!event.defaultPrevented) {
                if (navigation) {
                  navigation.navigate(state.routes[routeIndex]?.name);
                } else if (navigateToTab) {
                  navigateToTab(state.routes[routeIndex]?.key);
                }
              }
            }}
          />
        );
      })}
    </Animated.View>
  );
}

// ─── Layout Root ──────────────────────────────────────────────────────────────
export default function TabLayout() {
  const { Colors, settings } = useDatabase();
  const insets = useSafeAreaInsets();

  return (
    <>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={(props) => (
          <CustomTabBar {...props} Colors={Colors} insets={insets} />
        )}
      >
        <Tabs.Screen name="index" />
        <Tabs.Screen name="progress" />
        <Tabs.Screen name="tools" />
        <Tabs.Screen name="profile" />
        <Tabs.Screen name="todo" options={{ href: null }} />
        <Tabs.Screen name="history" options={{ href: null }} />
        <Tabs.Screen name="reminders" options={{ href: null }} />
        <Tabs.Screen name="habits" options={{ href: null }} />
      </Tabs>

    </>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  tabBarOuter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 64,
    flexDirection: "row",
    alignItems: "center",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowOffset: { width: 0, height: -4 },
    shadowRadius: 12,
    overflow: "hidden",
  },

  tabItem: {
    flex: 1,
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 8,
    gap: 2,
  },
  activeDot: {
    position: "absolute",
    bottom: 6,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  fabWrapper: {
    position: "absolute",
    alignSelf: "center",
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10000,
  },
  fab: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    elevation: 8,
    shadowColor: "#E84AAE",
    shadowOpacity: 0.45,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 16,
    borderWidth: 2,
  },
});