import { memo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { COLORS, SPACING, RADIUS, SPORTSBOOK_COLORS, SPORTSBOOK_NAMES, PICK_STATUS_COLORS, PICK_STATUS_LABELS } from '@/lib/theme';
import { timeAgo } from '@/lib/time';
import { avatarColorFor, initialFor } from '@/lib/avatar';

function PickCard({ pick, dropperName, currentUserId, onPress, onTail, onFade }) {
  const tails = pick.tails || [];
  const tailCount = tails.filter(t => t.action === 'tail').length;
  const fadeCount = tails.filter(t => t.action === 'fade').length;
  const myAction = tails.find(t => t.user_id === currentUserId)?.action;

  const sbColor = SPORTSBOOK_COLORS[pick.sportsbook] || COLORS.textMid;
  const statusColor = PICK_STATUS_COLORS[pick.status] || COLORS.pending;
  const edgeColor = myAction === 'tail' ? COLORS.winning : myAction === 'fade' ? COLORS.losing : 'transparent';

  // No accessibilityRole on this outer TouchableOpacity: it wraps two
  // independently pressable Tail/Fade buttons, and a button can't contain
  // another button (invalid HTML on web, ambiguous focus order with a
  // screen reader). Still fully pressable and labeled for assistive tech,
  // just without the "button" role/trait on the outer wrapper.
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.8} accessibilityLabel={`View pick: ${pick.title}`}>
      <View style={[styles.edge, { backgroundColor: edgeColor }]} />
      <View style={styles.body}>
        <View style={styles.topRow}>
          <View style={styles.dropperRow}>
            <View style={[styles.avatar, { backgroundColor: avatarColorFor(pick.dropper_id) }]}>
              <Text style={styles.avatarInitial}>{initialFor(dropperName)}</Text>
            </View>
            <View>
              <Text style={styles.dropperName}>{dropperName || 'Gang member'}</Text>
              <Text style={styles.timestamp}>{timeAgo(pick.created_at)}</Text>
            </View>
          </View>
          <View style={[styles.statusPill, { backgroundColor: statusColor + '20' }]}>
            <Text style={[styles.statusText, { color: statusColor }]}>{PICK_STATUS_LABELS[pick.status] || pick.status}</Text>
          </View>
        </View>

        <Text style={styles.title} numberOfLines={2}>{pick.title}</Text>

        <View style={styles.badgeRow}>
          {pick.sportsbook ? (
            <View style={[styles.sbBadge, { backgroundColor: sbColor + '20' }]}>
              <Text style={[styles.sbText, { color: sbColor }]}>{SPORTSBOOK_NAMES[pick.sportsbook] || pick.sportsbook}</Text>
            </View>
          ) : null}
          {pick.odds ? <Text style={styles.odds}>{pick.odds}</Text> : null}
        </View>

        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.tailBtn, myAction === 'tail' && styles.tailBtnActive]}
            onPress={onTail}
            accessibilityRole="button"
            accessibilityLabel={`Tail, ${tailCount}`}
            accessibilityState={{ selected: myAction === 'tail' }}
          >
            <Text style={[styles.tailText, myAction === 'tail' && styles.actionTextActive]}>Tail · {tailCount}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.fadeBtn, myAction === 'fade' && styles.fadeBtnActive]}
            onPress={onFade}
            accessibilityRole="button"
            accessibilityLabel={`Fade, ${fadeCount}`}
            accessibilityState={{ selected: myAction === 'fade' }}
          >
            <Text style={[styles.fadeText, myAction === 'fade' && styles.actionTextActive]}>Fade · {fadeCount}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  edge: { width: 4 },
  body: { flex: 1, padding: SPACING.lg },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: SPACING.sm },
  dropperRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  avatar: { width: 32, height: 32, borderRadius: RADIUS.full, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
  dropperName: { fontSize: 14, fontWeight: '500', color: COLORS.text },
  timestamp: { fontSize: 11, color: COLORS.textDim, marginTop: 1 },
  statusPill: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: RADIUS.full },
  statusText: { fontSize: 11, fontWeight: '500' },
  title: { fontSize: 16, fontWeight: '600', color: COLORS.text, marginBottom: SPACING.sm },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: SPACING.lg },
  sbBadge: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: RADIUS.sm },
  sbText: { fontSize: 11, fontWeight: '500' },
  odds: { fontSize: 13, fontWeight: '500', color: COLORS.textMid },
  actionRow: { flexDirection: 'row', gap: SPACING.sm },
  actionBtn: { flex: 1, paddingVertical: SPACING.md, borderRadius: RADIUS.md, alignItems: 'center', borderWidth: 1 },
  tailBtn: { borderColor: COLORS.winning + '40', backgroundColor: COLORS.winningBg },
  tailBtnActive: { backgroundColor: COLORS.winning, borderColor: COLORS.winning },
  fadeBtn: { borderColor: COLORS.losing + '40', backgroundColor: COLORS.losingBg },
  fadeBtnActive: { backgroundColor: COLORS.losing, borderColor: COLORS.losing },
  tailText: { fontSize: 13, fontWeight: '500', color: COLORS.winning },
  fadeText: { fontSize: 13, fontWeight: '500', color: COLORS.losing },
  actionTextActive: { color: COLORS.bg },
});

export default memo(PickCard);
