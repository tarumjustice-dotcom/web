import { Transaction, LoanRecord, Squad, Member, CategoryItem } from '../types';
import {
  DEFAULT_SQUADS,
  DEFAULT_MEMBERS,
  DEFAULT_CATEGORIES,
  DEFAULT_LOANS,
  getInitialTransactions,
} from '../data/initialData';

export const SHARED_STORAGE_KEYS = {
  TRANSACTIONS: 'kupit_transactions_v1',
  CATEGORIES: 'kupit_categories_v1',
  THEME: 'kupit_theme_v1',
  LOANS: 'kupit_loans_v1',
  SQUADS: 'kupit_squads_v1',
  MEMBERS: 'kupit_members_v3',
  CLEARED_TX_LOANS: 'kupit_cleared_tx_loans_v1',
};

export function loadStoredFinanceData(): {
  transactions: Transaction[];
  loans: LoanRecord[];
  squads: Squad[];
  members: Member[];
  categories: CategoryItem[];
} {
  if (localStorage.getItem(SHARED_STORAGE_KEYS.CLEARED_TX_LOANS) !== 'true') {
    localStorage.removeItem(SHARED_STORAGE_KEYS.TRANSACTIONS);
    localStorage.removeItem(SHARED_STORAGE_KEYS.LOANS);
    localStorage.setItem(SHARED_STORAGE_KEYS.CLEARED_TX_LOANS, 'true');
  }

  let transactions: Transaction[] = getInitialTransactions();
  try {
    const raw = localStorage.getItem(SHARED_STORAGE_KEYS.TRANSACTIONS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) transactions = parsed;
    }
  } catch {
    // ignore
  }

  let loans: LoanRecord[] = DEFAULT_LOANS;
  try {
    const raw = localStorage.getItem(SHARED_STORAGE_KEYS.LOANS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) loans = parsed;
    }
  } catch {
    // ignore
  }

  let squads: Squad[] = DEFAULT_SQUADS;
  try {
    const raw = localStorage.getItem(SHARED_STORAGE_KEYS.SQUADS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) squads = parsed;
    }
  } catch {
    // ignore
  }

  let members: Member[] = DEFAULT_MEMBERS;
  try {
    const raw = localStorage.getItem(SHARED_STORAGE_KEYS.MEMBERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) members = parsed;
    }
  } catch {
    // ignore
  }

  let categories: CategoryItem[] = DEFAULT_CATEGORIES;
  try {
    const raw = localStorage.getItem(SHARED_STORAGE_KEYS.CATEGORIES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) categories = parsed;
    }
  } catch {
    // ignore
  }

  return { transactions, loans, squads, members, categories };
}

export function loadInitialTheme(): boolean {
  const saved = localStorage.getItem(SHARED_STORAGE_KEYS.THEME);
  if (saved) return saved === 'dark';
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}
