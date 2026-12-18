import {
  AlertCircle,
  BarChart2,
  CheckCircle2,
  Lightbulb,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveFilter,
  ColumnSchema,
  DataRow,
  MeasureDef,
  VisualConfig,
} from '../types/bi';
import { AnalystTurn, runBusinessAnalyst } from '../utils/analystClient';

interface AnalystDrawerProps {
  open: boolean;
  datasetName: string;
  columns: ColumnSchema[];
  measures: MeasureDef[];
  filteredRows: DataRow[];
  totalRowCount: number;
  filters: ActiveFilter[];
  onClose: () => void;
  onAddVisual: (visual: Omit<VisualConfig, 'id'>) => void;
}

const STARTER_QUESTIONS = [
  'Why did performance change in the latest period?',
  'Which categories drive the strongest results?',
  'Identify notable risks, outliers, or unusual patterns.',
  'What should I prioritize improving this week?',
];

export function AnalystDrawer({
  open,
  datasetName,
  columns,
  measures,
  filteredRows,
  totalRowCount,
  filters,
  onClose,
  onAddVisual,
}: AnalystDrawerProps) {
  const [turns, setTurns] = useState<AnalystTurn[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [addedTurnIds, setAddedTurnIds] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, loading]);

  const activeHistory = useMemo(
    () =>
      turns
        .filter((t) => t.role === 'assistant' && t.response && t.question)
        .map((t) => ({ question: t.question!, answer: t.response!.answer })),
    [turns]
  );

  if (!open) return null;

  const submitQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    const userTurnId = `turn_u_${Date.now()}`;
    const assistantTurnId = `turn_a_${Date.now() + 1}`;
    setInput('');
    setTurns((prev) => [
      ...prev,
      {
        id: userTurnId,
        role: 'user',
        question,
        timestamp: new Date().toISOString(),
      },
    ]);
    setLoading(true);

    try {
      const response = await runBusinessAnalyst({
        question,
        datasetName,
        columns,
        measures,
        filteredRows,
        totalRowCount,
        filters,
        history: activeHistory,
      });
      setTurns((prev) => [
        ...prev,
        {
          id: assistantTurnId,
          role: 'assistant',
          question,
          response,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        {
          id: assistantTurnId,
          role: 'assistant',
          question,
          error:
            err instanceof Error
              ? err.message
              : 'Could not reach the AI Business Analyst service.',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuestion(input);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="AI Business Analyst"
        className="flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                AI Business Analyst
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Grounded in verified summaries · {filteredRows.length.toLocaleString()} of{' '}
                {totalRowCount.toLocaleString()} rows active
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTurns([]);
                  setAddedTurnIds(new Set());
                }}
                title="Clear conversation"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Business Analyst"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Conversation */}
        <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {turns.length === 0 ? (
            <div className="flex h-full flex-col justify-center gap-4 py-8">
              <div className="text-center">
                <MessageSquare className="mx-auto h-8 w-8 text-blue-500/80" />
                <h3 className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ask business questions with verified math
                </h3>
                <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                  Only aggregated summaries and locally computed facts leave the browser—raw rows
                  stay local. Active filters are automatically respected.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {STARTER_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submitQuestion(q)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-blue-600 dark:hover:bg-blue-950/40 dark:hover:text-blue-200"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn) => {
              if (turn.role === 'user') {
                return (
                  <div key={turn.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-blue-600 px-3.5 py-2 text-xs leading-relaxed text-white">
                      {turn.question}
                    </div>
                  </div>
                );
              }

              if (turn.error) {
                return (
                  <div
                    key={turn.id}
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{turn.error}</span>
                  </div>
                );
              }

              const res = turn.response;
              if (!res) return null;
              const chartAdded = addedTurnIds.has(turn.id);

              return (
                <div
                  key={turn.id}
                  className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  {res.insufficientData && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Insufficient data in the active slice to answer completely.</span>
                    </div>
                  )}

                  {/* Direct Answer */}
                  <p className="text-xs leading-relaxed text-slate-900 dark:text-slate-100">
                    {res.answer}
                  </p>

                  {/* Evidence metrics */}
                  {res.evidence.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                        Supporting figures
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {res.evidence.map((ev, i) => (
                          <div
                            key={`${ev.label}_${i}`}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                {ev.label}
                              </span>
                              <span
                                className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-medium ${
                                  ev.source === 'verified_calculation'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                }`}
                              >
                                {ev.source === 'verified_calculation' ? 'Verified' : 'Estimate'}
                              </span>
                            </div>
                            <div className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {ev.value}
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                              {ev.detail}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Calculation Note */}
                  {res.calculationNote && (
                    <div className="rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-slate-900/70 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Calculation note:{' '}
                      </span>
                      {res.calculationNote}
                    </div>
                  )}

                  {/* Optional Chart Suggestion */}
                  {res.visualPlan && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 dark:border-blue-900/60 dark:bg-blue-950/30">
                      <div className="flex min-w-0 items-center gap-2">
                        <BarChart2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                            {res.visualPlan.visualConfig.title}
                          </div>
                          <div className="text-[10px] text-slate-500 uppercase dark:text-slate-400">
                            {res.visualPlan.visualConfig.type} chart
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={chartAdded}
                        onClick={() => {
                          onAddVisual(res.visualPlan!.visualConfig);
                          setAddedTurnIds((prev) => new Set(prev).add(turn.id));
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 disabled:bg-emerald-600"
                      >
                        {chartAdded ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Added</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-3 w-3" />
                            <span>Add to Dashboard</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Recommendations */}
                  {res.recommendations.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                        <Lightbulb className="h-3 w-3 text-amber-500" />
                        <span>Recommendations</span>
                      </div>
                      <ul className="space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300">
                        {res.recommendations.map((rec, i) => (
                          <li key={i} className="list-disc">
                            {rec}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Follow-up questions */}
                  {res.followUpQuestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {res.followUpQuestions.map((fq) => (
                        <button
                          key={fq}
                          type="button"
                          disabled={loading}
                          onClick={() => submitQuestion(fq)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-600 dark:hover:text-blue-300"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              <span>Analyzing verified summaries and active filters…</span>
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500/30 dark:border-slate-700 dark:bg-slate-950">
            <input
              type="text"
              value={input}
              maxLength={400}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about revenue drops, top products, anomalies…"
              className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={loading || input.trim().length < 2}
              aria-label="Send question"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
