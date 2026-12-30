import {
  Check,
  Copy,
  Plus,
  ReceiptIndianRupee,
  Trash2,
  Vote,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  addTribeExpenseDoc,
  createTribePollDoc,
  deleteTribeExpenseDoc,
  deleteTribePollDoc,
  subscribeTribeExpenses,
  subscribeTribePolls,
  voteTribePollDoc,
} from '../services/firestoreService';
import {
  buildTribeSummaryText,
  computeExpenseBalances,
  computePollSummary,
  computeSettlementTransfers,
  TribeExpense,
  TribeExpenseCategory,
  TribePoll,
} from '../utils/tribePlanningUtils';

interface TribeUser {
  uid: string;
  displayName: string;
  photoURL?: string;
}

const EXPENSE_CATEGORIES: TribeExpenseCategory[] = [
  'Stay',
  'Food',
  'Transport',
  'Activity',
  'Other',
];

interface TribePollsPanelProps {
  tribeId: string;
  tribeOwnerId: string;
  currentUser: TribeUser;
  canCreatePoll?: boolean;
  onPollsChange?: (polls: TribePoll[]) => void;
}

export const TribePollsPanel: React.FC<TribePollsPanelProps> = ({
  tribeId,
  tribeOwnerId,
  currentUser,
  canCreatePoll = true,
  onPollsChange,
}) => {
  const [polls, setPolls] = useState<TribePoll[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [submitting, setSubmitting] = useState(false);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [optimisticVotes, setOptimisticVotes] = useState<Record<string, number>>({});

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribeTribePolls(
      tribeId,
      (nextPolls) => {
        setPolls(nextPolls);
        onPollsChange?.(nextPolls);
        setLoading(false);
      },
      () => {
        setError('Could not load shared polls.');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tribeId, onPollsChange]);

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanQ = question.trim();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!cleanQ) {
      setError('Enter a poll question first.');
      return;
    }
    if (cleanOpts.length < 2) {
      setError('Add at least two options to vote on.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createTribePollDoc(tribeId, currentUser, cleanQ, cleanOpts);
      setQuestion('');
      setOptions(['', '']);
      setShowForm(false);
    } catch {
      setError('Could not create poll. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (pollId: string, optionIdx: number) => {
    if (votingId) return;
    const prevOptimistic = optimisticVotes[pollId];
    setOptimisticVotes((prev) => ({ ...prev, [pollId]: optionIdx }));
    setVotingId(`${pollId}_${optionIdx}`);
    setError(null);
    try {
      await voteTribePollDoc(tribeId, pollId, currentUser.uid, optionIdx);
    } catch {
      setOptimisticVotes((prev) => {
        const next = { ...prev };
        if (prevOptimistic === undefined) {
          delete next[pollId];
        } else {
          next[pollId] = prevOptimistic;
        }
        return next;
      });
      setError('Could not record your vote.');
    } finally {
      setVotingId(null);
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    setError(null);
    try {
      await deleteTribePollDoc(tribeId, pollId);
    } catch {
      setError('Could not delete poll.');
    }
  };

  return (
    <div className="bg-[#f9f2ef] rounded-2xl p-4 space-y-3 border border-[#e0c0b1]/35">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#773300] inline-flex items-center gap-1.5">
          <Vote size={15} />
          <span>Shared Polls ({polls.length})</span>
        </span>
        {canCreatePoll ? (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowForm((prev) => !prev);
            }}
            className="spring-tap h-8 px-3 rounded-full bg-white hover:bg-[#ffdbca] text-[#9c4500] border border-[#e0c0b1]/55 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            {showForm ? <X size={13} /> : <Plus size={13} />}
            <span>{showForm ? 'Cancel' : 'New Poll'}</span>
          </button>
        ) : (
          <span className="text-[11px] font-medium text-[#584236]">
            Viewer · vote only
          </span>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-[#ba1a1a] bg-[#ffdad6]/70 px-3 py-2 rounded-xl"
        >
          {error}
        </p>
      )}

      {showForm && (
        <form
          onSubmit={handleCreatePoll}
          className="bg-white rounded-xl p-3.5 border border-[#e0c0b1]/45 space-y-2.5"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask the tribe (e.g. Where should we stay in Jaipur?)"
            maxLength={200}
            className="w-full h-9 px-3 rounded-lg bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
          />
          <div className="space-y-2">
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const next = [...options];
                    next[idx] = e.target.value;
                    setOptions(next);
                  }}
                  placeholder={`Option ${idx + 1}`}
                  maxLength={80}
                  className="flex-1 h-9 px-3 rounded-lg bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    aria-label={`Remove option ${idx + 1}`}
                    onClick={() =>
                      setOptions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="w-8 h-8 rounded-full text-[#8c7264] hover:text-[#ba1a1a] hover:bg-[#ffdad6]/50 inline-flex items-center justify-center cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            {options.length < 6 ? (
              <button
                type="button"
                onClick={() => setOptions((prev) => [...prev, ''])}
                className="text-[11px] font-semibold text-[#9c4500] hover:underline cursor-pointer"
              >
                + Add option (max 6)
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={submitting}
              className="spring-tap h-8 px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Poll'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-xs text-[#584236] py-2">Loading polls...</p>
      ) : polls.length === 0 ? (
        <p className="text-xs text-[#584236] bg-white rounded-xl px-3.5 py-3 border border-[#e0c0b1]/25">
          No polls yet — launch a quick vote on dates, stays, or routes!
        </p>
      ) : (
        <div className="space-y-3 max-h-80 overflow-y-auto pr-0.5">
          {polls.map((poll) => {
            const effectiveVotes =
              optimisticVotes[poll.id] !== undefined
                ? { ...poll.votesByUser, [currentUser.uid]: optimisticVotes[poll.id] }
                : poll.votesByUser;
            const summary = computePollSummary(
              poll.options,
              effectiveVotes,
              currentUser.uid
            );
            const canDelete =
              poll.authorId === currentUser.uid ||
              tribeOwnerId === currentUser.uid;
            return (
              <div
                key={poll.id}
                className="bg-white rounded-xl p-3.5 border border-[#e0c0b1]/35 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#1d1b19] leading-snug">
                      {poll.question}
                    </p>
                    <p className="text-[10px] text-[#8c7264] mt-0.5">
                      by {poll.authorName} · {summary.totalVotes}{' '}
                      {summary.totalVotes === 1 ? 'vote' : 'votes'}
                    </p>
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      aria-label={`Delete poll ${poll.question}`}
                      onClick={() => {
                        void handleDeletePoll(poll.id);
                      }}
                      className="w-7 h-7 rounded-full text-[#8c7264] hover:text-[#ba1a1a] hover:bg-[#ffdad6]/50 inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {summary.tallies.map((t) => (
                    <button
                      key={t.index}
                      type="button"
                      onClick={() => {
                        void handleVote(poll.id, t.index);
                      }}
                      aria-pressed={t.isUserVote}
                      className={`relative w-full text-left rounded-lg overflow-hidden border px-3 py-2 text-xs transition-colors cursor-pointer ${
                        t.isUserVote
                          ? 'border-[#ff7a1a] bg-[#fff5ed]'
                          : 'border-[#e0c0b1]/40 bg-[#f9f2ef]/60 hover:bg-[#f3ede9]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                          t.isUserVote
                            ? 'bg-[#ff7a1a]/20'
                            : t.isLeading
                              ? 'bg-[#d9a45f]/22'
                              : 'bg-[#e0c0b1]/28'
                        }`}
                        style={{ width: `${t.percent}%` }}
                      />
                      <span className="relative flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1d1b19] inline-flex items-center gap-1.5 min-w-0">
                          {t.isUserVote && (
                            <Check size={12} className="text-[#9c4500] shrink-0" />
                          )}
                          <span className="truncate">{t.label}</span>
                        </span>
                        <span className="text-[11px] font-bold text-[#584236] tabular-nums shrink-0">
                          {t.percent}%
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface TribeExpensesPanelProps {
  tribeId: string;
  tribeName: string;
  tribeOwnerId: string;
  memberIds: string[];
  memberProfiles?: Record<string, { displayName: string; photoURL?: string }>;
  canAddExpense?: boolean;
  currentUser: TribeUser;
  pollsForSummary: TribePoll[];
}

export const TribeExpensesPanel: React.FC<TribeExpensesPanelProps> = ({
  tribeId,
  tribeName,
  tribeOwnerId,
  memberIds,
  memberProfiles,
  canAddExpense = true,
  currentUser,
  pollsForSummary,
}) => {
  const [expenses, setExpenses] = useState<TribeExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<TribeExpenseCategory>('Food');
  const [selectedSplitIds, setSelectedSplitIds] = useState<string[]>([
    currentUser.uid,
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribeTribeExpenses(
      tribeId,
      (nextExpenses) => {
        setExpenses(nextExpenses);
        setLoading(false);
      },
      () => {
        setError('Could not load shared expenses.');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tribeId]);

  // Build known names map from current user, member profiles, and existing expenses
  const knownNames = useMemo(() => {
    const map: Record<string, string> = {
      [currentUser.uid]: currentUser.displayName || 'You',
    };
    if (memberProfiles) {
      Object.entries(memberProfiles).forEach(([uid, profile]) => {
        if (profile?.displayName) {
          map[uid] = profile.displayName;
        }
      });
    }
    expenses.forEach((exp) => {
      if (exp.paidById && exp.paidByName) {
        map[exp.paidById] = exp.paidByName;
      }
      Object.entries(exp.splitMemberNames || {}).forEach(([uid, name]) => {
        if (name) map[uid] = name;
      });
    });
    memberIds.forEach((uid, idx) => {
      if (!map[uid]) {
        map[uid] = `Member ${idx + 1}`;
      }
    });
    return map;
  }, [currentUser.displayName, currentUser.uid, expenses, memberIds, memberProfiles]);

  useEffect(() => {
    setSelectedSplitIds(memberIds.length > 0 ? memberIds : [currentUser.uid]);
  }, [memberIds, currentUser.uid]);

  const { totalSpend, balances } = useMemo(
    () => computeExpenseBalances(expenses),
    [expenses]
  );

  const transfers = useMemo(
    () => computeSettlementTransfers(balances),
    [balances]
  );

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!title.trim()) {
      setError('Enter an expense description.');
      return;
    }
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError('Enter a valid amount greater than ₹0.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await addTribeExpenseDoc(tribeId, currentUser, {
        title: title.trim(),
        amount: numeric,
        category,
        splitMemberIds:
          selectedSplitIds.length > 0 ? selectedSplitIds : memberIds,
        splitMemberNames: knownNames,
      });
      setTitle('');
      setAmount('');
      setShowForm(false);
    } catch {
      setError('Could not save expense. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopySummary = async () => {
    const summary = buildTribeSummaryText(
      tribeName,
      totalSpend,
      transfers,
      pollsForSummary
    );
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy summary to clipboard.');
    }
  };

  return (
    <div className="bg-[#f9f2ef] rounded-2xl p-4 space-y-3 border border-[#e0c0b1]/35">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#773300] inline-flex items-center gap-1.5 tabular-nums">
          <ReceiptIndianRupee size={15} />
          <span>
            Group Split · ₹{totalSpend.toLocaleString('en-IN')}
          </span>
        </span>
        <div className="flex items-center gap-1.5">
          {expenses.length > 0 && (
            <button
              type="button"
              onClick={() => {
                void handleCopySummary();
              }}
              aria-label="Copy expense settlement summary"
              className="spring-tap h-8 px-2.5 rounded-full bg-white hover:bg-[#f3ede9] text-[#584236] border border-[#e0c0b1]/55 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check size={12} className="text-[#15803d]" /> : <Copy size={12} />}
              <span>{copied ? 'Copied' : 'Summary'}</span>
            </button>
          )}
          {canAddExpense ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowForm((prev) => !prev);
              }}
              className="spring-tap h-8 px-3 rounded-full bg-white hover:bg-[#ffdbca] text-[#9c4500] border border-[#e0c0b1]/55 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              {showForm ? <X size={13} /> : <Plus size={13} />}
              <span>{showForm ? 'Cancel' : 'Add Expense'}</span>
            </button>
          ) : (
            <span className="text-[11px] font-medium text-[#584236]">
              Viewer · read only
            </span>
          )}
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-[#ba1a1a] bg-[#ffdad6]/70 px-3 py-2 rounded-xl"
        >
          {error}
        </p>
      )}

      {showForm && (
        <form
          onSubmit={handleAddExpense}
          className="bg-white rounded-xl p-3.5 border border-[#e0c0b1]/45 space-y-2.5"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What did you pay for? (e.g. Boat ride, Haveli dinner)"
            maxLength={120}
            className="w-full h-9 px-3 rounded-lg bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min="1"
              step="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Amount (₹)"
              className="h-9 px-3 rounded-lg bg-[#f9f2ef] text-xs text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
            />
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as TribeExpenseCategory)
              }
              aria-label="Expense category"
              className="h-9 px-2.5 rounded-lg bg-[#f9f2ef] text-xs text-[#1d1b19] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          {memberIds.length > 1 && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold text-[#584236]">
                Split equally between ({selectedSplitIds.length}):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {memberIds.map((uid) => {
                  const active = selectedSplitIds.includes(uid);
                  const label =
                    uid === currentUser.uid ? 'You' : knownNames[uid] || 'Member';
                  return (
                    <button
                      key={uid}
                      type="button"
                      onClick={() => {
                        setSelectedSplitIds((prev) =>
                          prev.includes(uid)
                            ? prev.length > 1
                              ? prev.filter((id) => id !== uid)
                              : prev
                            : [...prev, uid]
                        );
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                        active
                          ? 'bg-[#ffdbca] border-[#ff7a1a] text-[#773300]'
                          : 'bg-[#f9f2ef] border-[#e0c0b1]/50 text-[#584236]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="spring-tap h-8 px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      )}

      {/* Simplified Settlements */}
      {transfers.length > 0 && (
        <div className="bg-gradient-to-br from-[#fff9ee] to-[#fff1e0] rounded-xl p-3 border border-[#d9a45f]/45 space-y-1.5">
          <p className="text-[11px] font-bold text-[#9c4500]">
            Suggested Settlements
          </p>
          {transfers.map((tr, i) => (
            <p
              key={`${tr.fromId}-${tr.toId}-${i}`}
              className="text-xs text-[#1d1b19] tabular-nums"
            >
              <span className="font-semibold">{tr.fromName}</span> pays{' '}
              <span className="font-semibold">{tr.toName}</span>{' '}
              <span className="font-bold text-[#9c4500]">
                ₹{tr.amount.toLocaleString('en-IN')}
              </span>
            </p>
          ))}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-[#584236] py-2">Loading expenses...</p>
      ) : expenses.length === 0 ? (
        <p className="text-xs text-[#584236] bg-white rounded-xl px-3.5 py-3 border border-[#e0c0b1]/25">
          No shared expenses logged yet — add stays, cabs, or meals to split automatically.
        </p>
      ) : (
        <ul className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
          {expenses.map((exp) => {
            const canDelete =
              exp.paidById === currentUser.uid ||
              tribeOwnerId === currentUser.uid;
            const splitCount = Math.max(1, exp.splitMemberIds.length);
            return (
              <li
                key={exp.id}
                className="bg-white rounded-xl px-3.5 py-2.5 border border-[#e0c0b1]/30 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1d1b19] truncate">
                    {exp.title}
                  </p>
                  <p className="text-[10px] text-[#8c7264] tabular-nums">
                    {exp.category} · Paid by {exp.paidByName} · split {splitCount}
                    {splitCount === 1 ? ' way' : ' ways'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold text-[#1d1b19] tabular-nums">
                    ₹{Math.round(exp.amount).toLocaleString('en-IN')}
                  </span>
                  {canDelete && (
                    <button
                      type="button"
                      aria-label={`Delete expense ${exp.title}`}
                      onClick={() => {
                        void deleteTribeExpenseDoc(tribeId, exp.id).catch(() =>
                          setError('Could not delete expense.')
                        );
                      }}
                      className="w-7 h-7 rounded-full text-[#8c7264] hover:text-[#ba1a1a] hover:bg-[#ffdad6]/50 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
