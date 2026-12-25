export type TribeExpenseCategory =
  | 'Stay'
  | 'Food'
  | 'Transport'
  | 'Activity'
  | 'Other';

export interface TribePoll {
  id: string;
  question: string;
  options: string[];
  votesByUser: Record<string, number>;
  authorId: string;
  authorName: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface TribeExpense {
  id: string;
  title: string;
  amount: number;
  category: TribeExpenseCategory;
  paidById: string;
  paidByName: string;
  splitMemberIds: string[];
  splitMemberNames: Record<string, string>;
  createdAtMillis: number;
}

export interface PollOptionTally {
  index: number;
  label: string;
  votes: number;
  percent: number;
  isLeading: boolean;
  isUserVote: boolean;
}

export interface PollSummary {
  totalVotes: number;
  userVoteIndex: number | null;
  tallies: PollOptionTally[];
}

export interface MemberExpenseBalance {
  uid: string;
  name: string;
  paid: number;
  share: number;
  net: number; // positive = owed money, negative = owes money
}

export interface SettlementTransfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
}

/**
 * Computes vote counts, percentages, leading flags, and the signed-in user's
 * selected option index for a shared tribe poll.
 */
export function computePollSummary(
  options: string[],
  votesByUser: Record<string, number>,
  currentUid: string
): PollSummary {
  const counts = new Array<number>(options.length).fill(0);
  let totalVotes = 0;

  for (const idx of Object.values(votesByUser)) {
    if (typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < options.length) {
      counts[idx] += 1;
      totalVotes += 1;
    }
  }

  const maxVotes = counts.length > 0 ? Math.max(...counts) : 0;
  const rawUserVote = votesByUser[currentUid];
  const userVoteIndex =
    typeof rawUserVote === 'number' &&
    Number.isInteger(rawUserVote) &&
    rawUserVote >= 0 &&
    rawUserVote < options.length
      ? rawUserVote
      : null;

  const tallies: PollOptionTally[] = options.map((label, index) => {
    const votes = counts[index];
    return {
      index,
      label,
      votes,
      percent: totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0,
      isLeading: totalVotes > 0 && votes === maxVotes,
      isUserVote: userVoteIndex === index,
    };
  });

  return { totalVotes, userVoteIndex, tallies };
}

/**
 * Computes per-member totals paid, equal split shares across each expense's
 * participants, and net balances (positive = creditor, negative = debtor).
 */
export function computeExpenseBalances(
  expenses: readonly TribeExpense[]
): { totalSpend: number; balances: MemberExpenseBalance[] } {
  const map = new Map<string, { name: string; paid: number; share: number }>();

  const ensure = (uid: string, name?: string) => {
    const existing = map.get(uid);
    if (existing) {
      if (name && name.trim() && (!existing.name || existing.name === 'Member')) {
        existing.name = name.trim();
      }
      return existing;
    }
    const entry = {
      name: name?.trim() || 'Member',
      paid: 0,
      share: 0,
    };
    map.set(uid, entry);
    return entry;
  };

  let totalSpend = 0;

  for (const exp of expenses) {
    const amount = Number.isFinite(exp.amount) && exp.amount > 0 ? exp.amount : 0;
    if (amount === 0) continue;
    totalSpend += amount;

    const payer = ensure(exp.paidById, exp.paidByName);
    payer.paid += amount;

    const uniqueParticipants = Array.from(
      new Set(
        (exp.splitMemberIds.length > 0 ? exp.splitMemberIds : [exp.paidById]).filter(Boolean)
      )
    );
    const perPerson = amount / uniqueParticipants.length;

    for (const pid of uniqueParticipants) {
      const member = ensure(pid, exp.splitMemberNames?.[pid] || (pid === exp.paidById ? exp.paidByName : undefined));
      member.share += perPerson;
    }
  }

  const balances: MemberExpenseBalance[] = Array.from(map.entries())
    .map(([uid, v]) => {
      const paid = Math.round(v.paid);
      const share = Math.round(v.share);
      return {
        uid,
        name: v.name,
        paid,
        share,
        net: Math.round(v.paid - v.share),
      };
    })
    .sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));

  return { totalSpend: Math.round(totalSpend), balances };
}

/**
 * Greedy min-cash-flow settlement planner reducing group balances to concise
 * "X pays Y ₹Z" transfers.
 */
export function computeSettlementTransfers(
  balances: readonly MemberExpenseBalance[]
): SettlementTransfer[] {
  const creditors = balances
    .filter((b) => b.net > 1)
    .map((b) => ({ uid: b.uid, name: b.name, amount: b.net }))
    .sort((a, b) => b.amount - a.amount);

  const debtors = balances
    .filter((b) => b.net < -1)
    .map((b) => ({ uid: b.uid, name: b.name, amount: -b.net }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];
  let ci = 0;
  let di = 0;

  while (ci < creditors.length && di < debtors.length) {
    const c = creditors[ci];
    const d = debtors[di];
    const pay = Math.min(c.amount, d.amount);
    if (pay >= 1) {
      transfers.push({
        fromId: d.uid,
        fromName: d.name,
        toId: c.uid,
        toName: c.name,
        amount: Math.round(pay),
      });
    }
    c.amount -= pay;
    d.amount -= pay;
    if (c.amount <= 1) ci += 1;
    if (d.amount <= 1) di += 1;
  }

  return transfers;
}

/** Builds a clean plain-text tribe expense & poll summary suitable for sharing. */
export function buildTribeSummaryText(
  tribeName: string,
  totalSpend: number,
  transfers: readonly SettlementTransfer[],
  polls: readonly TribePoll[]
): string {
  const lines: string[] = [`Karvaan Tribe Summary — ${tribeName}`];
  lines.push(`Total group spend: ₹${Math.round(totalSpend).toLocaleString('en-IN')}`);

  if (transfers.length > 0) {
    lines.push('Settlements:');
    transfers.forEach((t) => {
      lines.push(
        `• ${t.fromName} pays ${t.toName} ₹${t.amount.toLocaleString('en-IN')}`
      );
    });
  } else {
    lines.push('All expenses are currently settled.');
  }

  if (polls.length > 0) {
    lines.push('Active Polls:');
    polls.slice(0, 3).forEach((poll) => {
      const summary = computePollSummary(poll.options, poll.votesByUser, '');
      const top = [...summary.tallies].sort((a, b) => b.votes - a.votes)[0];
      lines.push(
        `• ${poll.question} (${summary.totalVotes} votes${top && top.votes > 0 ? `, leading: ${top.label}` : ''})`
      );
    });
  }

  return lines.join('\n');
}
