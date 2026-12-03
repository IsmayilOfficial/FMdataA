import { Calendar, Hash, Type } from 'lucide-react';
import { ColumnType } from '../types/bi';

interface FieldIconProps {
  type: ColumnType;
  className?: string;
}

export function FieldIcon({ type, className = 'h-3.5 w-3.5 shrink-0' }: FieldIconProps) {
  if (type === 'number') {
    return (
      <Hash
        className={`${className} text-blue-600 dark:text-blue-400`}
        aria-label="Number field"
      />
    );
  }
  if (type === 'date') {
    return (
      <Calendar
        className={`${className} text-amber-600 dark:text-amber-400`}
        aria-label="Date field"
      />
    );
  }
  return (
    <Type
      className={`${className} text-slate-500 dark:text-slate-400`}
      aria-label="Text field"
    />
  );
}
