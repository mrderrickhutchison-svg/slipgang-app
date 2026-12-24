import { memo, useState } from 'react';
import { View, Text, TouchableOpacity, Modal, Linking, Alert, StyleSheet } from 'react-native';
import { PawPrint, ChevronDown, ChevronUp, Check, ArrowRight } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS } from '@/lib/theme';
import { timeAgo } from '@/lib/time';
import { avatarColorFor, initialFor } from '@/lib/avatar';
import PickCard from './PickCard';

function batchStatusSummary(picks) {
  const statuses = picks.map(p => p.status);
  if (statuses.every(s => s === 'won')) return { label: 'All Won', color: COLORS.winning };
  if (statuses.every(s => s === 'lost')) return { label: 'All Lost', color: COLORS.losing };
  if (statuses.some(s => s === 'live')) return { label: 'Live', color: COLORS.live };
  if (statuses.every(s => s === 'pending')) return { label: 'Pending', color: COLORS.pending };
  const won = statuses.filter(s => s === 'won').length;
  const lost = statuses.filter(s => s === 'lost').length;
  if (won + lost > 0) return { label: `${won}W-${lost}L`, color: COLORS.brand };
  return { label: 'Pending', color: COLORS.pending };
}

function BatchCard({ batch, dropperName, currentUserId, onPressPick, onTailPick, onFadePick, onTailAll }) {
  const [expanded, setExpanded] = useState(false);
  const [linkQueue, setLinkQueue] = useState(null);
  const [tailingAll, setTailingAll] = useState(false);

  const { picks } = batch;
  const status = batchStatusSummary(picks);
  const allTailed = picks.every(p => (p.tails || []).some(t => t.user_id === currentUserId && t.action === 'tail'));

  const handleTailAll = async () => {
    if (tailingAll) return;
    setTailingAll(true);
    await onTailAll(batch);
    setTailingAll(false);

    const withLinks = picks.filter(p => p.share_url);
    if (withLinks.length === 0) {
      Alert.alert('Tailed all', `Recorded your tail on all ${picks.length} picks.`);
      return;
    }

    // iOS can only bring one app to the foreground at a time, so we can't
    // reliably auto-chain openURL calls — only the first would actually
    // surface. Instead: open the first bet right away, then hand the rest to
    // the user as a tap-one-at-a-time list so they can place each and come
    // straight back for the next.
    Linking.openURL(withLinks[0].share_url).catch(() => {});
    setLinkQueue(withLinks.map((p, i) => ({ id: p.id, title: p.title, url: p.share_url, opened: i === 0 })));
  };

  const openQueueItem = (item) => {
    Linking.openURL(item.url).catch(() => {});
    setLinkQueue(prev => prev.map(x => (x.id === item.id ? { ...x, opened: true } : x)));
  };

  return (
    <View style={styles.card}>
      <View style={[styles.edge, { backgroundColor: allTailed ? COLORS.winning : 'transparent' }]} />
      <View style={styles.body}>
        <TouchableOpacity
          style={styles.header}
          onPress={() => setExpanded(!expanded)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} batch`}
          accessibilityState={{ expanded }}
        >
          <View style={styles.dropperRow}>
            <View style={[styles.avatar, { backgroundColor: avatarColorFor(batch.dropperId) }]}>
              <Text style={styles.avatarInitial}>{initialFor(dropperName)}</Text>
            </View>
            <View>
              <Text style={styles.dropperName}>{dropperName || 'Gang member'}</Text>
              <Text style={styles.timestamp}>{timeAgo(batch.createdAt)}</Text>
            </View>
          </View>
          <View style={[styles.statusPill, { backgroundColor: status.color + '20' }]}>
            <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setExpanded(!expanded)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} batch`}
          accessibilityState={{ expanded }}
        >
          <Text style={styles.title} numberOfLines={2}>{batch.title}</Text>
          <Text style={styles.summary}>{picks.length} pick{picks.length === 1 ? '' : 's'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tailAllBtn, allTailed && styles.tailAllBtnActive, tailingAll && { opacity: 0.6 }]}
          onPress={handleTailAll}
          disabled={tailingAll}
          accessibilityRole="button"
          accessibilityState={{ disabled: tailingAll, selected: allTailed }}
        >
          {allTailed && <Check size={14} color={COLORS.bg} />}
          <Text style={styles.tailAllText}>{allTailed ? 'Tailed all' : `Tail all ${picks.length}`}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.expandHintRow}
          onPress={() => setExpanded(!expanded)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
        >
          {expanded
            ? <ChevronUp size={14} color={COLORS.textDim} />
            : <ChevronDown size={14} color={COLORS.textDim} />}
          <Text style={styles.expandHint}>{expanded ? 'Hide picks' : `Show ${picks.length} picks`}</Text>
        </TouchableOpacity>

        {expanded && (
          <View style={styles.innerList}>
            {picks.map(pick => (
              <PickCard
                key={pick.id}
                pick={pick}
                dropperName={dropperName}
                currentUserId={currentUserId}
                onPress={() => onPressPick(pick.id)}
                onTail={() => onTailPick(pick.id)}
                onFade={() => onFadePick(pick.id)}
              />
            ))}
          </View>
        )}
      </View>

      <Modal visible={!!linkQueue} transparent animationType="fade" onRequestClose={() => setLinkQueue(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalTitleRow}>
              <PawPrint size={18} color={COLORS.brand} />
              <Text style={styles.modalTitle}>Tailed all {picks.length} picks</Text>
            </View>
            <Text style={styles.modalSubtitle}>Open each bet below to place it, then come back here for the next one.</Text>
            {linkQueue?.map((item, i) => (
              <TouchableOpacity
                key={item.id}
                style={styles.modalRow}
                onPress={() => openQueueItem(item)}
                disabled={item.opened}
                accessibilityRole="link"
                accessibilityLabel={`${item.opened ? 'Opened' : 'Open'} ${item.title}`}
                accessibilityState={{ disabled: item.opened }}
              >
                <View style={styles.modalRowLeading}>
                  {item.opened
                    ? <Check size={14} color={COLORS.winning} />
                    : <Text style={styles.modalRowIndex}>{i + 1}</Text>}
                </View>
                <Text style={styles.modalRowText} numberOfLines={1}>{item.title}</Text>
                {!item.opened && (
                  <View style={styles.modalRowCtaRow}>
                    <Text style={styles.modalRowCta}>Open</Text>
                    <ArrowRight size={14} color={COLORS.brand} />
                  </View>
                )}
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={styles.modalDoneBtn} onPress={() => setLinkQueue(null)} accessibilityRole="button">
              <Text style={styles.modalDoneText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: SPACING.sm },
  dropperRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  avatar: { width: 32, height: 32, borderRadius: RADIUS.full, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
  dropperName: { fontSize: 14, fontWeight: '500', color: COLORS.text },
  timestamp: { fontSize: 11, color: COLORS.textDim, marginTop: 1 },
  statusPill: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: RADIUS.full },
  statusText: { fontSize: 11, fontWeight: '500' },
  title: { fontSize: 16, fontWeight: '600', color: COLORS.text, marginBottom: 2 },
  summary: { fontSize: 13, color: COLORS.textMid, marginBottom: SPACING.lg },
  tailAllBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: SPACING.xs, backgroundColor: COLORS.winning, paddingVertical: SPACING.md, borderRadius: RADIUS.md },
  tailAllBtnActive: { opacity: 0.85 },
  tailAllText: { fontSize: 14, fontWeight: '600', color: COLORS.bg },
  expandHintRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: SPACING.xs, marginTop: SPACING.sm },
  expandHint: { fontSize: 12, color: COLORS.textDim },
  innerList: { marginTop: SPACING.lg, paddingTop: SPACING.lg, borderTopWidth: 1, borderTopColor: COLORS.border, gap: SPACING.md },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: SPACING.xl },
  modalCard: { backgroundColor: COLORS.bgCard, borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.lg },
  modalTitleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: SPACING.xs },
  modalTitle: { fontSize: 17, fontWeight: '600', color: COLORS.text },
  modalSubtitle: { fontSize: 13, color: COLORS.textMid, marginBottom: SPACING.lg },
  modalRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border, gap: SPACING.sm },
  modalRowLeading: { width: 20, alignItems: 'center' },
  modalRowIndex: { fontSize: 13, fontWeight: '500', color: COLORS.textMid },
  modalRowText: { flex: 1, fontSize: 14, fontWeight: '600', color: COLORS.text },
  modalRowCtaRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  modalRowCta: { fontSize: 13, fontWeight: '500', color: COLORS.brand },
  modalDoneBtn: { marginTop: SPACING.lg, backgroundColor: COLORS.brand, paddingVertical: SPACING.lg, borderRadius: RADIUS.md, alignItems: 'center' },
  modalDoneText: { fontSize: 15, fontWeight: '600', color: COLORS.bg },
});

export default memo(BatchCard);
