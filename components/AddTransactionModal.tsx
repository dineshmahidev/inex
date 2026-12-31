import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatInputWithCommas } from '@/constants/theme';
import { useDatabase } from '@/hooks/useDatabase';
import * as Haptics from 'expo-haptics';
import { interstitialAdManager } from '@/utils/ads';
import {
  TrendingUp, TrendingDown, Pencil, Tag, Sparkles, X,
  Coffee, Car, Zap, CreditCard, Wallet, Briefcase,
  ShoppingBag, Heart, Film, GraduationCap,
} from 'lucide-react-native';

const CAT_ICON: Record<string, any> = {
  'Food & Dining': Coffee,
  'Travel & Cabs': Car,
  'Home Bills': Zap,
  'EMI & Loans': CreditCard,
  'Salary': Wallet,
  'Other Income': Briefcase,
  'Shopping': ShoppingBag,
  'Health': Heart,
  'Entertainment': Film,
  'Education': GraduationCap,
};

interface AddTransactionModalProps {
  visible: boolean;
  onClose: () => void;
  onAdd: (tx: any) => void;
  initialData?: any;
  onUpdate?: (id: string, tx: any) => void;
}

export function AddTransactionModal({
  visible,
  onClose,
  onAdd,
  initialData,
  onUpdate,
}: AddTransactionModalProps) {
  const { categories, detectCategory, Colors } = useDatabase();
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [isAiSuggesting, setIsAiSuggesting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (visible && initialData) {
      setType(initialData.type);
      setAmount(formatInputWithCommas(initialData.amount.toString()));
      setCategoryId(initialData.categoryId);
      setNote(initialData.note || '');
    } else if (visible) {
      reset();
    }
  }, [visible, initialData]);

  useEffect(() => {
    if (visible) setIsSubmitting(false);
  }, [visible]);

  useEffect(() => {
    if (!initialData && note.length > 3) {
      const detected = detectCategory(note);
      if (detected && detected !== categoryId) {
        setCategoryId(detected);
        setIsAiSuggesting(true);
        setTimeout(() => setIsAiSuggesting(false), 2000);
      }
    }
  }, [note]);

  const reset = () => {
    setAmount('');
    setNote('');
    setCategoryId('');
    setType('expense');
  };

  const handleSave = async () => {
    if (isSubmitting) return;
    const cleanAmountStr = amount.replace(/,/g, '');
    if (!cleanAmountStr || !categoryId) {
      Alert.alert('Missing Info', 'Please enter an amount and select a category.');
      return;
    }
    setIsSubmitting(true);
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const parsedAmount = parseFloat(cleanAmountStr);
      if (initialData && onUpdate) {
        await onUpdate(initialData.id, {
          amount: parsedAmount, type, categoryId, note, date: initialData.date,
        });
      } else {
        await onAdd({ amount: parsedAmount, type, categoryId, note, date: new Date().toISOString() });
        interstitialAdManager.showAd();
      }
      onClose();
    } catch (e) {
      console.error('Failed to save transaction', e);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredCats = categories.filter((c) => c.type === type);
  const isIncome = type === 'income';
  const accent = isIncome ? '#10B981' : Colors.primary;

  return (
    <Modal visible={visible} animationType="slide" transparent={false}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            {/* Header */}
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                <View style={[styles.headerIcon, { backgroundColor: accent + '25' }]}>
                  {initialData ? <Pencil size={18} color={accent} /> : <TrendingDown size={18} color={accent} />}
                </View>
                <Text style={styles.title}>
                  {initialData ? 'Edit Transaction' : 'New Transaction'}
                </Text>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <X size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            {/* Income / Expense Toggle */}
            <View style={styles.typeToggle}>
              <TouchableOpacity
                style={[styles.typeBtn, isIncome && { backgroundColor: '#10B981' }]}
                onPress={() => setType('income')}
                activeOpacity={0.8}
              >
                <TrendingUp size={17} color={isIncome ? '#FFFFFF' : 'rgba(255,255,255,0.55)'} />
                <Text style={[styles.typeBtnText, isIncome && styles.typeBtnTextActive]}>
                  Income
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.typeBtn, !isIncome && { backgroundColor: Colors.primary }]}
                onPress={() => setType('expense')}
                activeOpacity={0.8}
              >
                <TrendingDown size={17} color={!isIncome ? '#FFFFFF' : 'rgba(255,255,255,0.55)'} />
                <Text style={[styles.typeBtnText, !isIncome && styles.typeBtnTextActive]}>
                  Expense
                </Text>
              </TouchableOpacity>
            </View>

            {/* Amount Input */}
            <View style={[styles.amountBox, { borderColor: accent }]}>
              <Text style={[styles.amountPrefix, { color: accent }]}>
                {isIncome ? '+' : '-'}
              </Text>
              <TextInput
                style={[styles.amountInput, { color: accent }]}
                placeholder="0.00"
                placeholderTextColor="rgba(255,255,255,0.25)"
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={(text) => setAmount(formatInputWithCommas(text))}
                autoFocus
              />
            </View>

            {/* Note Input */}
            <View style={styles.noteBox}>
              <View style={styles.labelRow}>
                <Pencil size={13} color="rgba(255,255,255,0.65)" />
                <Text style={styles.inputLabel}>Note</Text>
              </View>
              <TextInput
                style={styles.noteInput}
                placeholder="What was this for?"
                placeholderTextColor="rgba(255,255,255,0.35)"
                value={note}
                onChangeText={setNote}
                multiline
              />
              {isAiSuggesting && (
                <View style={styles.aiTag}>
                  <Sparkles size={11} color="#10B981" />
                  <Text style={styles.aiTagText}>AI auto-categorized</Text>
                </View>
              )}
            </View>

            {/* Category Picker */}
            <View style={styles.labelRow}>
              <Tag size={13} color="rgba(255,255,255,0.65)" />
              <Text style={styles.inputLabel}>Category</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.catScroll}
              contentContainerStyle={styles.catScrollContent}
            >
              {filteredCats.map((cat) => {
                const isSelected = categoryId === cat.id;
                const CatIcon = CAT_ICON[cat.name] || Tag;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.catChip,
                      isSelected && { backgroundColor: cat.color + '25', borderColor: cat.color },
                    ]}
                    onPress={() => setCategoryId(cat.id)}
                  >
                    <CatIcon size={15} color={isSelected ? cat.color : 'rgba(255,255,255,0.65)'} />
                    <Text style={[styles.catChipText, isSelected && { color: cat.color }]}>
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Save Button */}
            <TouchableOpacity
              style={[
                styles.saveBtn,
                { backgroundColor: accent, shadowColor: accent },
                isSubmitting && { opacity: 0.7 },
              ]}
              onPress={handleSave}
              disabled={isSubmitting}
              activeOpacity={0.8}
            >
              <Text style={styles.saveBtnText}>
                {isSubmitting ? 'Saving…' : initialData ? 'Update Transaction' : 'Add Transaction'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#34343B' },
  content: { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 34 },

  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  headerIcon: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
  },
  title: { fontSize: 19, fontWeight: '800', color: '#FFFFFF' },
  closeBtn: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center', justifyContent: 'center',
  },

  // Type Toggle
  typeToggle: {
    flexDirection: 'row',
    backgroundColor: '#2A2A32',
    borderRadius: 18,
    padding: 5,
    marginBottom: 20,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  typeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
  },
  typeBtnText: { fontSize: 14, fontWeight: '700', color: 'rgba(255,255,255,0.55)' },
  typeBtnTextActive: { color: '#FFFFFF' },

  // Amount
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2A2A32',
    borderWidth: 1.5,
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 10,
    marginBottom: 20,
  },
  amountPrefix: { fontSize: 32, fontWeight: '900', marginRight: 4 },
  amountInput: { flex: 1, fontSize: 38, fontWeight: '900', letterSpacing: -1 },

  // Note
  noteBox: { marginBottom: 22, position: 'relative' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  inputLabel: { fontSize: 13, fontWeight: '700', color: 'rgba(255,255,255,0.65)' },
  noteInput: {
    backgroundColor: '#2A2A32',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    padding: 14,
    fontSize: 15,
    color: '#FFFFFF',
    minHeight: 64,
    textAlignVertical: 'top',
  },
  aiTag: {
    position: 'absolute',
    bottom: -20,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16,185,129,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  aiTagText: { fontSize: 11, color: '#10B981', fontWeight: '700' },

  // Category
  catScroll: { marginBottom: 24, marginHorizontal: -22 },
  catScrollContent: { paddingHorizontal: 22, gap: 10 },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#2A2A32',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  catChipText: { fontSize: 13, fontWeight: '700', color: 'rgba(255,255,255,0.75)' },

  // Save
  saveBtn: {
    borderRadius: 20,
    paddingVertical: 17,
    alignItems: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 5,
  },
  saveBtnText: { color: '#FFF', fontSize: 16, fontWeight: '800' },
});
