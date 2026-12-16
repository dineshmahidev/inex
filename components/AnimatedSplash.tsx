import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import LottieView from 'lottie-react-native';
import { Fonts } from '@/constants/fonts';

const { width } = Dimensions.get('window');

interface Props {
  ready: boolean;
  onFinish: () => void;
  color?: string;
}

const features = [
  { text: "Habit Tracker", color: "#F472B6", anim: require('../assets/cycle_rider.json') },
  { text: "Income & Expense", color: "#FB923C", anim: require('../assets/Super hero.json') },
  { text: "Sticky Notes", color: "#FBBF24", anim: require('../assets/Smiley.json') },
  { text: "Todo Partner", color: "#34D399", anim: require('../assets/running pigeon.json') },
  { text: "Bill Reminder", color: "#60A5FA", anim: require('../assets/Cartoon Tooth Character.json') },
];

export default function AnimatedSplash({ ready, onFinish, color = '#F472B6' }: Props) {
  const logoScale = useRef(new Animated.Value(0.5)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoRotate = useRef(new Animated.Value(-6)).current;

  const textTranslateY = useRef(new Animated.Value(16)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;

  const bottomOpacity = useRef(new Animated.Value(0)).current;
  const bottomTranslateY = useRef(new Animated.Value(24)).current;

  const containerOpacity = useRef(new Animated.Value(1)).current;
  const progress = useRef(new Animated.Value(0)).current;

  const orbA = useRef(new Animated.Value(0)).current;
  const orbB = useRef(new Animated.Value(0)).current;

  const [featureIndex, setFeatureIndex] = useState(0);
  const featureFade = useRef(new Animated.Value(0)).current;
  const featureSlide = useRef(new Animated.Value(12)).current;

  // Entry animation: logo, brand text, then feature pill / progress
  useEffect(() => {
    Animated.sequence([
      Animated.delay(200),
      Animated.parallel([
        Animated.spring(logoScale, { toValue: 1, friction: 6, tension: 40, useNativeDriver: true }),
        Animated.timing(logoOpacity, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.spring(logoRotate, { toValue: 0, friction: 6, tension: 40, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.spring(textTranslateY, { toValue: 0, friction: 7, tension: 45, useNativeDriver: true }),
        Animated.timing(textOpacity, { toValue: 1, duration: 350, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(bottomOpacity, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.spring(bottomTranslateY, { toValue: 0, friction: 7, tension: 45, useNativeDriver: true }),
      ]),
    ]).start();

    // Slow continuous loading bar + floating orbs
    Animated.timing(progress, {
      toValue: 1,
      duration: 2600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();

    const loopOrb = (value: Animated.Value, duration: number, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(value, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(value, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ])
      ).start();
    loopOrb(orbA, 2600, 0);
    loopOrb(orbB, 3200, 400);
  }, []);

  // Cycle feature labels
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const run = () => {
      featureSlide.setValue(12);
      featureFade.setValue(0);
      Animated.sequence([
        Animated.parallel([
          Animated.timing(featureFade, { toValue: 1, duration: 350, useNativeDriver: true }),
          Animated.spring(featureSlide, { toValue: 0, friction: 7, tension: 45, useNativeDriver: true }),
        ]),
        Animated.delay(1300),
        Animated.timing(featureFade, { toValue: 0, duration: 300, useNativeDriver: true }),
      ]).start();
    };

    const start = setTimeout(() => {
      run();
      interval = setInterval(() => {
        setFeatureIndex((prev) => (prev + 1) % features.length);
        run();
      }, 1900);
    }, 1000);

    return () => {
      clearTimeout(start);
      if (interval) clearInterval(interval);
    };
  }, []);

  // Fade out when app is ready
  useEffect(() => {
    if (ready) {
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 450,
        delay: 700,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) onFinish();
      });
    }
  }, [ready]);

  const currentFeature = features[featureIndex];

  const orbATransform = {
    opacity: orbA.interpolate({ inputRange: [0, 1], outputRange: [0.22, 0.36] }),
    transform: [{ translateY: orbA.interpolate({ inputRange: [0, 1], outputRange: [0, -22] }) }],
  };
  const orbBTransform = {
    opacity: orbB.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.3] }),
    transform: [{ translateY: orbB.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) }],
  };

  return (
    <Animated.View style={[styles.container, { opacity: containerOpacity }]}>
      <StatusBar style="light" />
      <LinearGradient
        colors={['#1E1B2E', '#34343B', '#221E33']}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* Decorative orbs */}
      <Animated.View pointerEvents="none" style={[styles.orb, styles.orbPink, orbATransform]} />
      <Animated.View pointerEvents="none" style={[styles.orb, styles.orbPurple, orbBTransform]} />
      <Animated.View pointerEvents="none" style={[styles.orb, styles.orbCyan, orbATransform]} />

      {/* Center hero */}
      <View style={styles.hero}>
        <Animated.View
          style={[
            styles.logoTile,
            {
              opacity: logoOpacity,
              transform: [
                { scale: logoScale },
                { rotate: logoRotate.interpolate({ inputRange: [-6, 0], outputRange: ['-6deg', '0deg'] }) },
              ],
            },
          ]}
        >
          <Image
            source={require('../assets/splash_logo.png')}
            style={styles.logoImage}
            resizeMode="contain"
          />
        </Animated.View>

        <Animated.View
          style={{
            opacity: textOpacity,
            transform: [{ translateY: textTranslateY }],
            alignItems: 'center',
            marginTop: 26,
          }}
        >
          <Text style={styles.brandText}>Tracksy</Text>
          <Text style={styles.tagline}>HABITS · MONEY · NOTES · TODOS</Text>
        </Animated.View>
      </View>

      {/* Feature pill */}
      <Animated.View
        style={[
          styles.featureWrap,
          { opacity: bottomOpacity, transform: [{ translateY: bottomTranslateY }] },
        ]}
      >
        <Animated.View
          style={[
            styles.featurePill,
            { opacity: featureFade, transform: [{ translateY: featureSlide }] },
          ]}
        >
          <LottieView
            key={featureIndex}
            source={currentFeature.anim}
            autoPlay
            loop
            style={styles.lottie}
          />
          <Text style={[styles.featureText, { color: currentFeature.color }]}>
            {currentFeature.text}
          </Text>
        </Animated.View>
      </Animated.View>

      {/* Loading bar */}
      <Animated.View style={[styles.progressWrap, { opacity: bottomOpacity }]}>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              {
                backgroundColor: color,
                width: progress.interpolate({ inputRange: [0, 1], outputRange: ['8%', '100%'] }),
              },
            ]}
          />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 99999,
    backgroundColor: '#1E1B2E',
  },
  orb: {
    position: 'absolute',
    borderRadius: 999,
  },
  orbPink: {
    width: 280,
    height: 280,
    backgroundColor: '#E84AAE',
    top: -90,
    left: -80,
  },
  orbPurple: {
    width: 260,
    height: 260,
    backgroundColor: '#8B5CF6',
    top: '38%',
    right: -120,
  },
  orbCyan: {
    width: 220,
    height: 220,
    backgroundColor: '#27C6E8',
    bottom: -70,
    left: -60,
  },
  hero: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -40,
  },
  logoTile: {
    width: 140,
    height: 140,
    borderRadius: 42,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#E84AAE',
        shadowOpacity: 0.35,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 10 },
      },
      android: { elevation: 12 },
    }),
  },
  logoImage: {
    width: 102,
    height: 102,
  },
  brandText: {
    fontSize: 46,
    fontFamily: Fonts.black,
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  tagline: {
    marginTop: 10,
    fontSize: 11,
    fontFamily: Fonts.semiBold,
    color: '#B7B5C0',
    letterSpacing: 1.6,
  },
  featureWrap: {
    position: 'absolute',
    bottom: 110,
    width: '100%',
    alignItems: 'center',
  },
  featurePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 22,
    paddingVertical: 4,
    borderRadius: 34,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    minWidth: Math.min(width - 80, 260),
  },
  lottie: {
    width: 68,
    height: 68,
    marginRight: 6,
  },
  featureText: {
    fontSize: 16,
    fontFamily: Fonts.bold,
    letterSpacing: 0.2,
  },
  progressWrap: {
    position: 'absolute',
    bottom: 56,
    width: '100%',
    alignItems: 'center',
  },
  progressTrack: {
    width: 140,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    borderRadius: 2,
  },
});
