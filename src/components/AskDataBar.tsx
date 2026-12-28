import { Loader2, MessageSquare, Sparkles, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { ColumnSchema, isNumericColumnType } from '../types/bi';

interface AskDataBarProps {
  columns: ColumnSchema[];
  isLoading: boolean;
  error: string | null;
  lastExplanation: string | null;
  onSubmitQuestion: (question: string) => void;
  onDismissFeedback: () => void;
  onOpenAnalyst?: () => void;
}

export function AskDataBar({
  columns,
  isLoading,
  error,
  lastExplanation,
  onSubmitQuestion,
  onDismissFeedback,
  onOpenAnalyst,
}: AskDataBarProps) {
  const { t } = useLanguage();
  const [question, setQuestion] = useState('');

  const suggestions = useMemo(() => {
    const numCols = columns.filter((c) => isNumericColumnType(c.type));
    const dateCol = columns.find((c) => c.type === 'date');
    const catCol = columns.find((c) => !isNumericColumnType(c.type) && c.type !== 'id');

    const prompts: string[] = [];
    if (dateCol && numCols[0]) {
      prompts.push(
        `Show ${numCols[0].name} trend over ${dateCol.name} with forecast and anomalies`
      );
    }
    if (numCols.length >= 2) {
      prompts.push(`Correlation heatmap across numeric metrics`);
      if (catCol) {
        prompts.push(
          `Compare ${numCols[0].name} vs ${numCols[1].name} by ${catCol.name} as scatter`
        );
      }
    }
    if (catCol && numCols[0]) {
      prompts.push(`Top ${catCol.name} breakdown by ${numCols[0].name}`);
    }
    return prompts.slice(0, 3);
  }, [columns]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || isLoading) return;
    onSubmitQuestion(trimmed);
  };

  return (
    <section
      aria-label="Ask your data"
      className="border-b border-slate-200 bg-slate-50/75 px-3 py-2 sm:px-4 dark:border-slate-800 dark:bg-slate-900/70"
    >
      <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-[160px] flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-2xs focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500/30 dark:border-slate-700 dark:bg-slate-950">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
          <input
            type="text"
            value={question}
            maxLength={400}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={t(
              "Ask your data in plain English (e.g. 'Forecast revenue over date' or 'Correlation matrix')…",
              "Məlumatınıza sadə dildə sual verin (məs. 'Gəliri proqnozlaşdır' və ya 'Korrelyasiya matrisi')…"
            )}
            aria-label={t('Ask your data question', 'Məlumat sualı')}
            className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          {question && !isLoading && (
            <button
              type="button"
              onClick={() => setQuestion('')}
              aria-label={t('Clear question', 'Sualı təmizlə')}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={isLoading || question.trim().length < 2}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{t('Building…', 'Hazırlanır…')}</span>
            </>
          ) : (
            <span>{t('Ask data', 'Sual ver')}</span>
          )}
        </button>

        {onOpenAnalyst && (
          <button
            type="button"
            onClick={onOpenAnalyst}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>{t('AI Analyst', 'AI Analitik')}</span>
          </button>
        )}

        {suggestions.length > 0 && (
          <div className="hidden items-center gap-1.5 xl:flex">
            {suggestions.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isLoading}
                onClick={() => {
                  setQuestion(prompt);
                  onSubmitQuestion(prompt);
                }}
                className="max-w-[230px] truncate rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-600 dark:hover:text-blue-300"
                title={prompt}
              >
                {prompt}
              </button>
            ))}
          </div>
        )}
      </form>

      {(error || lastExplanation) && (
        <div
          role={error ? 'alert' : 'status'}
          className={`mt-1.5 flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs ${
            error
              ? 'border border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200'
              : 'border border-blue-200 bg-blue-50/70 text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100'
          }`}
        >
          <span className="min-w-0 truncate">{error ?? lastExplanation}</span>
          <button
            type="button"
            onClick={onDismissFeedback}
            aria-label="Dismiss ask data message"
            className="shrink-0 rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </section>
  );
}
