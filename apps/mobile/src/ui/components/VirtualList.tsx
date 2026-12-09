import type { ReactElement } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { spacing } from '../tokens';

interface VirtualListProps<T> {
  data: readonly T[];
  keyExtractor: (item: T) => string;
  renderItem: (item: T) => ReactElement;
  /** Lo que va encima de la lista (título, filtros): se desplaza con ella. */
  header?: ReactElement | null;
  /** Lo que se ve si no hay elementos (o mientras cargan). */
  empty?: ReactElement | null;
  /** Lo que va debajo de los elementos (cargar más, fin de la lista). */
  footer?: ReactElement | null;
  /** Se acerca el final de la lista: para cargar más (BL-10). */
  onEndReached?: () => void;
  /** Separación entre elementos. */
  gap?: number;
  testID?: string;
}

/**
 * Lista virtualizada (RNF-001, Fase 12) para las listas que crecen con el club: personas,
 * bandeja e historial. Solo monta lo que se ve y algo más. Va en una
 * `<Screen scroll={false} padded={false}>`: el margen lo pone la propia lista.
 */
export function VirtualList<T>({
  data,
  keyExtractor,
  renderItem,
  header,
  empty,
  footer,
  onEndReached,
  gap = spacing.sm,
  testID,
}: VirtualListProps<T>) {
  return (
    <FlatList
      testID={testID}
      data={data}
      keyExtractor={keyExtractor}
      renderItem={({ item }) => renderItem(item)}
      ListHeaderComponent={header ? <View style={styles.header}>{header}</View> : undefined}
      ListEmptyComponent={empty ?? undefined}
      ListFooterComponent={footer ?? undefined}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      contentContainerStyle={[styles.content, { gap }]}
      initialNumToRender={12}
      maxToRenderPerBatch={12}
      windowSize={9}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, flexGrow: 1 },
  header: { gap: spacing.sm, paddingBottom: spacing.xs },
});
