import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTribeSummaryText,
  computeExpenseBalances,
  computePollSummary,
  computeSettlementTransfers,
  TribeExpense,
} from './tribePlanningUtils';

test('computePollSummary calculates counts, percentages, leading option, and user choice', () => {
  const summary = computePollSummary(
    ['Ziro Valley', 'Spiti', 'Hampi'],
    { u1: 0, u2: 1, u3: 0, u4: 99 },
    'u2'
  );
  assert.equal(summary.totalVotes, 3);
  assert.equal(summary.userVoteIndex, 1);
  assert.equal(summary.tallies[0].votes, 2);
  assert.equal(summary.tallies[0].percent, 67);
  assert.equal(summary.tallies[0].isLeading, true);
  assert.equal(summary.tallies[1].isUserVote, true);
  assert.equal(summary.tallies[1].percent, 33);
  assert.equal(summary.tallies[2].votes, 0);
});

test('computeExpenseBalances and computeSettlementTransfers simplify group debts accurately', () => {
  const expenses: TribeExpense[] = [
    {
      id: 'e1',
      title: 'Haveli Stay',
      amount: 6000,
      category: 'Stay',
      paidById: 'u1',
      paidByName: 'Mustafa',
      splitMemberIds: ['u1', 'u2', 'u3'],
      splitMemberNames: { u1: 'Mustafa', u2: 'Asha', u3: 'Kabir' },
      createdAtMillis: 1,
    },
    {
      id: 'e2',
      title: 'Cab to Fort',
      amount: 1500,
      category: 'Transport',
      paidById: 'u2',
      paidByName: 'Asha',
      splitMemberIds: ['u1', 'u2', 'u3'],
      splitMemberNames: { u1: 'Mustafa', u2: 'Asha', u3: 'Kabir' },
      createdAtMillis: 2,
    },
  ];

  const { totalSpend, balances } = computeExpenseBalances(expenses);
  assert.equal(totalSpend, 7500);
  // Share each = 2500 -> Mustafa +3500, Asha -1000, Kabir -2500
  const byId = Object.fromEntries(balances.map((b) => [b.uid, b.net]));
  assert.equal(byId.u1, 3500);
  assert.equal(byId.u2, -1000);
  assert.equal(byId.u3, -2500);

  const transfers = computeSettlementTransfers(balances);
  assert.equal(transfers.length, 2);
  assert.deepEqual(
    transfers.map((t) => `${t.fromName}->${t.toName}:${t.amount}`),
    ['Kabir->Mustafa:2500', 'Asha->Mustafa:1000']
  );

  const text = buildTribeSummaryText('Jaipur Crew', totalSpend, transfers, []);
  assert.match(text, /₹7,500/);
  assert.match(text, /Kabir pays Mustafa ₹2,500/);
});
