import {
  Calendar,
  DollarSign,
  Hash,
  KeyRound,
  Percent,
  ToggleLeft,
  Type,
} from 'lucide-react';
import { ColumnType } from '../types/bi';

interface FieldIconProps {
  type: ColumnType;
  className?: string;
}

export function FieldIcon({ type, className = 'h-3.5 w-3.5 shrink-0' }: FieldIconProps) {
  switch (type) {
    case 'number':
      return (
        <Hash
          className={`${className} text-blue-600 dark:text-blue-400`}
          aria-label="Number field"
        />
      );
    case 'currency':
      return (
        <DollarSign
          className={`${className} text-emerald-600 dark:text-emerald-400`}
          aria-label="Currency field"
        />
      );
    case 'percentage':
      return (
        <Percent
          className={`${className} text-violet-600 dark:text-violet-400`}
          aria-label="Percentage field"
        />
      );
    case 'date':
      return (
        <Calendar
          className={`${className} text-amber-600 dark:text-amber-400`}
          aria-label="Date field"
        />
      );
    case 'boolean':
      return (
        <ToggleLeft
          className={`${className} text-cyan-600 dark:text-cyan-400`}
          aria-label="Boolean field"
        />
      );
    case 'id':
      return (
        <KeyRound
          className={`${className} text-indigo-500 dark:text-indigo-400`}
          aria-label="ID field"
        />
      );
    case 'text':
    default:
      return (
        <Type
          className={`${className} text-slate-500 dark:text-slate-400`}
          aria-label="Text field"
        />
      );
  }
}
