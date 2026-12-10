import { COLORS } from '../theme/colors';
export const REPORT_CATEGORIES = [
  {
    key: 'injured',
    label: 'Animal ferido',
    icon: 'healing',
    color: COLORS.danger,
    bgColor: COLORS.dangerSoft,
    borderColor: COLORS.dangerBorder,
  },
  {
    key: 'abuse',
    label: 'Maus-tratos',
    icon: 'report-problem',
    color: COLORS.purple,
    bgColor: COLORS.purpleSoft,
    borderColor: COLORS.purpleBorder,
  },
  {
    key: 'abandoned',
    label: 'Abandono',
    icon: 'pets',
    color: COLORS.secondary,
    bgColor: COLORS.secondarySoft,
    borderColor: COLORS.secondaryBorder,
  },
  {
    key: 'puppies_at_risk',
    label: 'Filhotes em risco',
    icon: 'favorite',
    color: COLORS.warm,
    bgColor: COLORS.warningSoft,
    borderColor: COLORS.warmBorder,
  },
];

export const REPORT_URGENCIES = [
  {
    key: 'high',
    label: 'Alta',
    badgeLabel: 'Alta urgência',
    description: 'Risco imediato à vida ou ferimento grave',
    icon: 'priority-high',
    color: COLORS.danger,
    accentColor: COLORS.dangerAccent,
    bgColor: COLORS.dangerSoft,
    borderColor: COLORS.dangerBorder,
  },
  {
    key: 'medium',
    label: 'Média',
    badgeLabel: 'Média',
    description: 'Precisa de atenção e avaliação breve',
    icon: 'error-outline',
    color: COLORS.warning,
    accentColor: COLORS.warningAccent,
    bgColor: COLORS.warningSoft,
    borderColor: COLORS.warningBorder,
  },
  {
    key: 'low',
    label: 'Baixa',
    badgeLabel: 'Baixa',
    description: 'Situação estável, sem risco imediato',
    icon: 'low-priority',
    color: COLORS.textSecondary,
    accentColor: COLORS.secondary,
    bgColor: COLORS.background,
    borderColor: COLORS.border,
  },
];

export const REPORT_STATUS_MAP = {
  pending: { text: 'Pendente', color: COLORS.warningAccent },
  seen: { text: 'Visualizado', color: COLORS.secondary },
  in_progress: { text: 'Em Andamento', color: COLORS.purple },
  resolved: { text: 'Resolvido', color: COLORS.primary },
  invalid: { text: 'Inválido', color: COLORS.dangerAccent },
};

const CATEGORY_MAP = Object.fromEntries(REPORT_CATEGORIES.map((item) => [item.key, item]));
const URGENCY_MAP = Object.fromEntries(REPORT_URGENCIES.map((item) => [item.key, item]));

export function getCategoryInfo(categoryKey) {
  return CATEGORY_MAP[categoryKey] || null;
}

export function getUrgencyInfo(urgencyKey) {
  return URGENCY_MAP[urgencyKey] || URGENCY_MAP.medium;
}
