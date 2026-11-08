import { modernBankingColors } from '@/theme/tokens';
import { useState } from 'react';
import { StyleSheet, View, Image, TouchableOpacity, ActivityIndicator } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Plus, XCircle, FileText } from 'lucide-react-native';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n';
import { LocalLoanSupportingDocument } from '@/features/finance/api/finance.api';

const SUPPORTING_DOCUMENT_GRID_SLOTS = 6;
const SUPPORTING_DOCUMENT_GRID_COLUMNS = 3;
const SUPPORTING_DOCUMENT_GRID_GAP = 8;

type SupportingDocumentGridItem =
  | { kind: 'add' }
  | { kind: 'document'; document: LocalLoanSupportingDocument }
  | { kind: 'empty'; index: number };

export function formatDocumentSize(size: number) {
  if (!size) return '';
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

interface LoanSupportingDocumentGridProps {
  documents: LocalLoanSupportingDocument[];
  maxFiles: number;
  onAdd: () => void;
  onRemove: (localId: string) => void;
}

export function LoanSupportingDocumentGrid({
  documents,
  maxFiles,
  onAdd,
  onRemove,
}: LoanSupportingDocumentGridProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const canAdd = documents.length < maxFiles;
  const [gridWidth, setGridWidth] = useState(0);
  const gridSlotSize = gridWidth > 0
    ? (gridWidth - SUPPORTING_DOCUMENT_GRID_GAP * (SUPPORTING_DOCUMENT_GRID_COLUMNS - 1)) / SUPPORTING_DOCUMENT_GRID_COLUMNS
    : 0;
  const slotDimensions = gridSlotSize > 0
    ? { height: gridSlotSize, width: gridSlotSize }
    : { aspectRatio: 1, width: '31%' as const };
  const emptySlotCount = Math.max(
    0,
    SUPPORTING_DOCUMENT_GRID_SLOTS - documents.length - (canAdd ? 1 : 0),
  );
  const gridItems: SupportingDocumentGridItem[] = [
    ...(canAdd ? [{ kind: 'add' as const }] : []),
    ...documents.map((document) => ({ kind: 'document' as const, document })),
    ...Array.from({ length: emptySlotCount }, (_, index) => ({ kind: 'empty' as const, index })),
  ];
  const gridRows = [
    gridItems.slice(0, SUPPORTING_DOCUMENT_GRID_COLUMNS),
    gridItems.slice(SUPPORTING_DOCUMENT_GRID_COLUMNS, SUPPORTING_DOCUMENT_GRID_SLOTS),
  ];

  const renderGridItem = (item: SupportingDocumentGridItem) => {
    if (item.kind === 'add') {
      return (
        <TouchableOpacity
          key="add-supporting-document"
          accessibilityRole="button"
          accessibilityLabel={t('finance.loanApply.form.supportingDocumentsAdd')}
          activeOpacity={0.8}
          onPress={onAdd}
          style={[
            styles.addButton,
            { backgroundColor: `${theme.primary}08`, borderColor: theme.primary },
            slotDimensions,
          ]}
        >
          <Plus color={theme.primary} size={30} strokeWidth={1.8} />
          <AppText style={[{ color: theme.primary }, styles.addButtonText]}>
            {t('finance.loanApply.form.supportingDocumentsAdd')}
          </AppText>
        </TouchableOpacity>
      );
    }

    if (item.kind === 'empty') {
      return (
        <View
          key={`empty-supporting-document-slot-${item.index}`}
          style={[
            styles.emptySlot,
            { backgroundColor: `${theme.primary}08`, borderColor: `${theme.primary}99` },
            slotDimensions,
          ]}
        >
          <AppText style={[{ color: theme.mutedForeground }, styles.emptySlotText]}>
          {t('finance.loanApply.form.supportingDocumentsSlot')} {item.index + 1}
          </AppText>
        </View>
      );
    }

    const { document } = item;
    const isImage = document.mimeType.startsWith('image/');
    const isUploading = document.status === 'UPLOADING';
    const isFailed = document.status === 'FAILED';
    return (
      <View
        key={document.localId}
        style={[
          styles.documentCard,
          { borderColor: isFailed ? theme.destructive : theme.border, backgroundColor: theme.input },
          slotDimensions,
        ]}
      >
        <View style={[styles.documentPreview, { flex: 1 }]}>
          {isImage ? (
            <Image resizeMode="cover" source={{ uri: document.uri }} style={styles.documentImage} />
          ) : (
            <View style={styles.pdfPreview}>
              <FileText color={theme.primary} size={32} strokeWidth={1.6} />
              <AppText style={[{ color: theme.primary }, styles.pdfText]}>PDF</AppText>
            </View>
          )}
          {isUploading ? (
            <View style={styles.uploadingOverlay}>
              <ActivityIndicator color={modernBankingColors.white} />
            </View>
          ) : null}
        </View>
        <View style={[styles.documentInfo, { backgroundColor: theme.input }]}>
          <AppText color="foreground" numberOfLines={1} style={styles.documentName}>
            {document.name}
          </AppText>
          {document.size ? (
            <AppText color="mutedForeground" numberOfLines={1} style={styles.documentSize}>
              {formatDocumentSize(document.size)}
            </AppText>
          ) : null}
        </View>
        <TouchableOpacity
          accessibilityLabel={t('finance.loanApply.form.supportingDocumentsRemove')}
          hitSlop={6}
          onPress={() => onRemove(document.localId)}
          style={[styles.removeButton, { backgroundColor: theme.destructive }]}
        >
          <XCircle color={modernBankingColors.white} size={16} />
        </TouchableOpacity>
        {isFailed ? (
          <View style={[styles.failedOverlay, { backgroundColor: theme.destructive }]}>
            <AppText color="background" numberOfLines={1} style={styles.failedText}>
              {t('finance.loanApply.form.supportingDocumentsFailed')}
            </AppText>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <AppText style={[styles.title, { color: theme.foreground }]}>
        {t('finance.loanApply.form.supportingDocumentsTitle')}
      </AppText>
      <AppText color="mutedForeground" style={styles.subtitle} variant="caption">
        {t('finance.loanApply.form.supportingDocumentsSubtitle')}
      </AppText>

      <View onLayout={({ nativeEvent }) => setGridWidth(nativeEvent.layout.width)} style={styles.grid}>
        {gridRows.map((row, rowIndex) => (
          <View key={`supporting-document-row-${rowIndex}`} style={styles.gridRow}>
            {row.map(renderGridItem)}
          </View>
        ))}
      </View>

      <AppText color="mutedForeground" style={styles.formatsText} variant="caption">
        {t('finance.loanApply.form.supportingDocumentsFormats')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  title: { fontSize: 13, fontWeight: '700' },
  subtitle: { fontSize: 11 },
  grid: { gap: SUPPORTING_DOCUMENT_GRID_GAP },
  gridRow: { flexDirection: 'row', gap: SUPPORTING_DOCUMENT_GRID_GAP },
  addButton: {
    alignItems: 'center',
    borderRadius: 12,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    justifyContent: 'center',
    padding: 8,
  },
  addButtonText: { fontSize: 11, fontWeight: '600', marginTop: 4, textAlign: 'center' },
  emptySlot: {
    alignItems: 'center',
    borderRadius: 12,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    justifyContent: 'center',
  },
  emptySlotText: { fontSize: 13, fontWeight: '600' },
  documentCard: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  documentPreview: { flex: 1, justifyContent: 'center', minHeight: 0 },
  documentImage: { flex: 1, height: '100%', width: '100%' },
  pdfPreview: { alignItems: 'center', gap: 3, justifyContent: 'center' },
  pdfText: { fontSize: 10, fontWeight: '700' },
  uploadingOverlay: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, alignItems: 'center', backgroundColor: '#00000035', justifyContent: 'center' },
  documentInfo: { gap: 1, paddingHorizontal: 7, paddingVertical: 5, opacity: 0.95 },
  documentName: { fontSize: 10.5, fontWeight: '600' },
  documentSize: { fontSize: 9.5 },
  removeButton: { alignItems: 'center', borderRadius: 12, height: 24, justifyContent: 'center', position: 'absolute', right: 6, top: 6, width: 24 },
  failedOverlay: { bottom: 0, left: 0, paddingHorizontal: 6, paddingVertical: 3, position: 'absolute', right: 0, opacity: 0.9 },
  failedText: { fontSize: 9, textAlign: 'center' },
  formatsText: { fontSize: 10.5 },
});
