export const REPORT_CATEGORIES = [
  {
    key: 'injured',
    label: 'Animal ferido',
    icon: 'healing',
    color: '#c0392b',
    bgColor: '#fdecea',
    borderColor: '#f5b7b1',
  },
  {
    key: 'abuse',
    label: 'Maus-tratos',
    icon: 'report-problem',
    color: '#8e44ad',
    bgColor: '#f5eef8',
    borderColor: '#d7bde2',
  },
  {
    key: 'abandoned',
    label: 'Abandono',
    icon: 'pets',
    color: '#2980b9',
    bgColor: '#ebf5fb',
    borderColor: '#aed6f1',
  },
  {
    key: 'puppies_at_risk',
    label: 'Filhotes em risco',
    icon: 'favorite',
    color: '#d35400',
    bgColor: '#fef5e7',
    borderColor: '#f5cba7',
  },
];

export const REPORT_URGENCIES = [
  {
    key: 'high',
    label: 'Alta',
    badgeLabel: 'Alta urgência',
    description: 'Risco imediato à vida ou ferimento grave',
    icon: 'priority-high',
    color: '#c0392b',
    accentColor: '#e74c3c',
    bgColor: '#fdecea',
    borderColor: '#f5b7b1',
  },
  {
    key: 'medium',
    label: 'Média',
    badgeLabel: 'Média',
    description: 'Precisa de atenção e avaliação breve',
    icon: 'error-outline',
    color: '#b9770e',
    accentColor: '#f39c12',
    bgColor: '#fef5e7',
    borderColor: '#fad7a0',
  },
  {
    key: 'low',
    label: 'Baixa',
    badgeLabel: 'Baixa',
    description: 'Situação estável, sem risco imediato',
    icon: 'low-priority',
    color: '#576574',
    accentColor: '#5dade2',
    bgColor: '#f4f6f8',
    borderColor: '#dce1e7',
  },
];

export const REPORT_STATUS_MAP = {
  pending: { text: 'Pendente', color: '#f39c12' },
  seen: { text: 'Visualizado', color: '#3498db' },
  in_progress: { text: 'Em Andamento', color: '#9b59b6' },
  resolved: { text: 'Resolvido', color: '#2ecc71' },
  invalid: { text: 'Inválido', color: '#e74c3c' },
};

const CATEGORY_MAP = Object.fromEntries(REPORT_CATEGORIES.map((item) => [item.key, item]));
const URGENCY_MAP = Object.fromEntries(REPORT_URGENCIES.map((item) => [item.key, item]));

export function getCategoryInfo(categoryKey) {
  return CATEGORY_MAP[categoryKey] || null;
}

export function getUrgencyInfo(urgencyKey) {
  return URGENCY_MAP[urgencyKey] || URGENCY_MAP.medium;
}
