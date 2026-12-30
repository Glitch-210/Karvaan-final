import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeVibeCompatibilityPercent,
  normalizeSafeGroupLink,
  parseDescriptionWithLinks,
  validateBuddyListingInput,
  validateMeetupInput,
} from './tribesSocialUtils';

test('normalizeSafeGroupLink accepts https URLs and rejects unsafe schemes', () => {
  assert.deepEqual(normalizeSafeGroupLink(''), { ok: true, value: undefined });
  assert.deepEqual(
    normalizeSafeGroupLink('  https://chat.whatsapp.com/Abc123XYZ  '),
    { ok: true, value: 'https://chat.whatsapp.com/Abc123XYZ' }
  );
  assert.equal(normalizeSafeGroupLink('http://chat.whatsapp.com/abc').ok, false);
  assert.equal(normalizeSafeGroupLink('javascript:alert(1)').ok, false);
  assert.equal(normalizeSafeGroupLink('data:text/html,<script>').ok, false);
  assert.equal(normalizeSafeGroupLink(`https://example.com/${'a'.repeat(300)}`).ok, false);
});

test('parseDescriptionWithLinks masks chat URLs until user joins', () => {
  const desc = 'Join us at 6am! Chat here: https://chat.whatsapp.com/InviteCode123 before Sunday.';
  const nonMember = parseDescriptionWithLinks(desc, false);
  assert.equal(nonMember.some((s) => s.type === 'link'), false);
  assert.equal(nonMember.some((s) => s.type === 'masked_link'), true);
  assert.equal(nonMember.some((s) => s.value.includes('InviteCode123')), false);

  const member = parseDescriptionWithLinks(desc, true);
  const linkSeg = member.find((s) => s.type === 'link');
  assert.ok(linkSeg);
  assert.equal(linkSeg.value, 'https://chat.whatsapp.com/InviteCode123');
});

test('computeVibeCompatibilityPercent rewards closer 5-axis vectors', () => {
  assert.equal(
    computeVibeCompatibilityPercent([80, 60, 40, 70, 50], [80, 60, 40, 70, 50]),
    99
  );
  const high = computeVibeCompatibilityPercent([80, 60, 40, 70, 50], [75, 55, 45, 70, 52]);
  const low = computeVibeCompatibilityPercent([95, 90, 90, 90, 90], [10, 10, 10, 10, 10]);
  assert.ok(high > low);
  assert.equal(computeVibeCompatibilityPercent(undefined, [1, 2, 3, 4, 5]), 72);
});

test('validateBuddyListingInput and validateMeetupInput enforce bounds and safe links', () => {
  const buddy = validateBuddyListingInput({
    destinationName: 'Hampi',
    datesLabel: 'Nov 10–14',
    travelPace: 'Slow',
    vibeNote: 'Bouldering and sunrise temples.',
  });
  assert.equal(buddy.ok, true);

  const badBuddy = validateBuddyListingInput({
    destinationName: '',
    datesLabel: 'Nov 10–14',
    travelPace: 'Slow',
    vibeNote: 'Hi',
  });
  assert.equal(badBuddy.ok, false);

  const meetup = validateMeetupInput({
    title: 'Filter Coffee Crawl',
    description: 'Walk through Malleshwaram',
    destinationName: 'Bengaluru',
    spotName: 'CTR Corner',
    dateTimeLabel: 'Sat 8:30 AM',
    category: 'Food',
    maxAttendees: 12,
    groupLink: 'https://t.me/karvaan_blr',
  });
  assert.equal(meetup.ok, true);

  const badMeetup = validateMeetupInput({
    title: 'Crawl',
    description: 'Walk',
    destinationName: 'Bengaluru',
    spotName: 'CTR',
    dateTimeLabel: 'Sat',
    category: 'Food',
    maxAttendees: 1,
  });
  assert.equal(badMeetup.ok, false);
});
