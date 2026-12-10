import { COLORS } from '../theme/colors';
import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Pressable,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { REPORT_CATEGORIES, REPORT_URGENCIES } from '../constants/reportOptions';

const FilterModal = ({
  visible,
  onClose,
  category = null,
  urgency = null,
  status = null,
  sortByPriority = true,
  statusOptions = null,
  showSort = false,
  onApply,
}) => {
  const insets = useSafeAreaInsets();
  const [draftCategory, setDraftCategory] = useState(category);
  const [draftUrgency, setDraftUrgency] = useState(urgency);
  const [draftStatus, setDraftStatus] = useState(status);
  const [draftSortByPriority, setDraftSortByPriority] = useState(sortByPriority);

  useEffect(() => {
    if (visible) {
      setDraftCategory(category);
      setDraftUrgency(urgency);
      setDraftStatus(status);
      setDraftSortByPriority(sortByPriority);
    }
  }, [visible, category, urgency, status, sortByPriority]);

  const handleClear = () => {
    setDraftCategory(null);
    setDraftUrgency(null);
    setDraftStatus(null);
    setDraftSortByPriority(true);
  };

  const handleApply = () => {
    onApply({
      category: draftCategory,
      urgency: draftUrgency,
      status: draftStatus,
      sortByPriority: draftSortByPriority,
    });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <Text style={styles.title}>Filtrar denúncias</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <MaterialIcons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={styles.body}>
            {showSort && (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Ordenação</Text>
                <View style={styles.optionsWrap}>
                  <TouchableOpacity
                    style={[styles.optionPill, draftSortByPriority && styles.optionPillActive]}
                    onPress={() => setDraftSortByPriority(true)}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        draftSortByPriority && styles.optionTextActive,
                      ]}
                    >
                      Prioridade crítica
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.optionPill, !draftSortByPriority && styles.optionPillActive]}
                    onPress={() => setDraftSortByPriority(false)}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        !draftSortByPriority && styles.optionTextActive,
                      ]}
                    >
                      Mais recentes
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {statusOptions && (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Status</Text>
                <View style={styles.optionsWrap}>
                  <TouchableOpacity
                    style={[styles.optionPill, !draftStatus && styles.optionPillActive]}
                    onPress={() => setDraftStatus(null)}
                  >
                    <Text style={[styles.optionText, !draftStatus && styles.optionTextActive]}>
                      Todos
                    </Text>
                  </TouchableOpacity>
                  {statusOptions.map((item) => {
                    const isSelected = draftStatus === item.key;
                    return (
                      <TouchableOpacity
                        key={item.key}
                        style={[styles.optionPill, isSelected && styles.optionPillActive]}
                        onPress={() => setDraftStatus(isSelected ? null : item.key)}
                      >
                        <Text style={[styles.optionText, isSelected && styles.optionTextActive]}>
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Categoria</Text>
              <View style={styles.optionsWrap}>
                <TouchableOpacity
                  style={[styles.optionPill, !draftCategory && styles.optionPillActive]}
                  onPress={() => setDraftCategory(null)}
                >
                  <Text style={[styles.optionText, !draftCategory && styles.optionTextActive]}>
                    Todas
                  </Text>
                </TouchableOpacity>
                {REPORT_CATEGORIES.map((cat) => {
                  const isSelected = draftCategory === cat.key;
                  return (
                    <TouchableOpacity
                      key={cat.key}
                      style={[styles.optionPill, isSelected && styles.optionPillActive]}
                      onPress={() => setDraftCategory(isSelected ? null : cat.key)}
                    >
                      <MaterialIcons
                        name={cat.icon}
                        size={15}
                        color={isSelected ? '#fff' : COLORS.textSecondary}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={[styles.optionText, isSelected && styles.optionTextActive]}>
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Urgência</Text>
              <View style={styles.optionsWrap}>
                <TouchableOpacity
                  style={[styles.optionPill, !draftUrgency && styles.optionPillActive]}
                  onPress={() => setDraftUrgency(null)}
                >
                  <Text style={[styles.optionText, !draftUrgency && styles.optionTextActive]}>
                    Todas
                  </Text>
                </TouchableOpacity>
                {REPORT_URGENCIES.map((urg) => {
                  const isSelected = draftUrgency === urg.key;
                  return (
                    <TouchableOpacity
                      key={urg.key}
                      style={[styles.optionPill, isSelected && styles.optionPillActive]}
                      onPress={() => setDraftUrgency(isSelected ? null : urg.key)}
                    >
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: isSelected ? '#fff' : urg.accentColor },
                        ]}
                      />
                      <Text style={[styles.optionText, isSelected && styles.optionTextActive]}>
                        {urg.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.clearButton} onPress={handleClear}>
              <Text style={styles.clearButtonText}>Limpar</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.applyButton} onPress={handleApply}>
              <Text style={styles.applyButtonText}>Aplicar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: '80%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    marginBottom: 12,
  },
  section: {
    marginBottom: 18,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  optionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  optionPillActive: {
    backgroundColor: COLORS.text,
  },
  optionText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  optionTextActive: {
    color: '#fff',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.background,
    gap: 12,
  },
  clearButton: {
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: COLORS.background,
  },
  clearButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  applyButton: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
  },
  applyButtonText: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#fff',
  },
});

export default FilterModal;
