import { useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  useAnimatedValue,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

import { useTheme } from '../theme';
import { pitchColors, touchTarget } from '../tokens';
import { AppText } from './AppText';

/**
 * Campo de fútbol en SVG (`FootballPitch`, §10). Dibuja las líneas y superpone los marcadores
 * como botones accesibles. Coordenadas normalizadas: `x` 0..1 (izquierda → derecha) e `y` 0..1
 * (portería rival → propia). Lo reutilizará el `LineupEditor` de la Fase 7.
 */
export interface PitchMarker {
  key: string;
  x: number;
  y: number;
  /** Texto dentro del marcador (puesto abreviado o dorsal). */
  label: string;
  accessibilityLabel: string;
  selected?: boolean;
}

interface FootballPitchProps {
  markers: readonly PitchMarker[];
  onPressMarker?: (index: number) => void;
  /** Toque en el campo (para mover el marcador seleccionado). */
  onPressPitch?: (x: number, y: number) => void;
  /**
   * Arrastrar marcadores (BL-18): los que admite `canDragMarker` siguen al dedo en cuanto se
   * mueve y, al soltarlos, `onDropMarker` recibe el punto en las mismas coordenadas (fuera de
   * 0..1 si cae fuera del campo). Un toque sin mover sigue siendo `onPressMarker`.
   */
  canDragMarker?: (index: number) => boolean;
  /** Empieza (`index`) o termina (`null`) un arrastre: para que no se desplace la pantalla. */
  onDragMarker?: (index: number | null) => void;
  onDropMarker?: (index: number, x: number, y: number) => void;
  accessibilityLabel: string;
  testID?: string;
}

/** Lo que hay que mover el dedo para que un toque pase a ser un arrastre. */
export const UMBRAL_ARRASTRE = 8;

/** Alto / ancho del campo (para situar en él lo que se suelta encima). */
export const PITCH_RATIO = 1.45;
const RATIO = PITCH_RATIO;
const MARKER = touchTarget.min;
const CESPED = pitchColors.cesped;
const LINEAS = pitchColors.lineas;

export function FootballPitch({
  markers,
  onPressMarker,
  onPressPitch,
  canDragMarker,
  onDragMarker,
  onDropMarker,
  accessibilityLabel,
  testID,
}: FootballPitchProps) {
  const { palette } = useTheme();
  const [width, setWidth] = useState(300);
  const height = width * RATIO;
  // Arrastre de un marcador: dónde empezó el toque y cuál se mueve.
  const inicio = useRef<{ i: number; x: number; y: number } | null>(null);
  const [arrastrado, setArrastrado] = useState<number | null>(null);
  const dx = useAnimatedValue(0);
  const dy = useAnimatedValue(0);
  const arrastrable = (i: number) => Boolean(onDropMarker && canDragMarker?.(i));
  const terminar = () => {
    inicio.current = null;
    setArrastrado(null);
    dx.setValue(0);
    dy.setValue(0);
    onDragMarker?.(null);
  };
  const soltar = (i: number, e: GestureResponderEvent) => {
    const origen = inicio.current;
    const m = markers[i];
    terminar();
    if (!origen || origen.i !== i || !m) return;
    onDropMarker?.(
      i,
      m.x + (e.nativeEvent.pageX - origen.x) / width,
      m.y + (e.nativeEvent.pageY - origen.y) / height,
    );
  };
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const onPress = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    onPressPitch?.(locationX / width, locationY / height);
  };

  return (
    <View onLayout={onLayout} style={styles.wrap}>
      <Pressable
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={onPressPitch ? 'button' : 'image'}
        onPress={onPressPitch ? onPress : undefined}
        style={{ width, height }}
      >
        <Svg width={width} height={height} viewBox="0 0 100 145">
          <Rect x={0} y={0} width={100} height={145} fill={CESPED} />
          <Rect x={4} y={4} width={92} height={137} fill="none" stroke={LINEAS} strokeWidth={0.8} />
          <Line x1={4} y1={72.5} x2={96} y2={72.5} stroke={LINEAS} strokeWidth={0.8} />
          <Circle cx={50} cy={72.5} r={12} fill="none" stroke={LINEAS} strokeWidth={0.8} />
          <Rect x={24} y={4} width={52} height={22} fill="none" stroke={LINEAS} strokeWidth={0.8} />
          <Rect x={38} y={4} width={24} height={8} fill="none" stroke={LINEAS} strokeWidth={0.8} />
          <Rect
            x={24}
            y={119}
            width={52}
            height={22}
            fill="none"
            stroke={LINEAS}
            strokeWidth={0.8}
          />
          <Rect
            x={38}
            y={133}
            width={24}
            height={8}
            fill="none"
            stroke={LINEAS}
            strokeWidth={0.8}
          />
        </Svg>
      </Pressable>
      {markers.map((m, i) => (
        // El envoltorio toma el gesto solo si el dedo se mueve: un toque llega al botón.
        <Animated.View
          key={m.key}
          testID={testID ? `${testID}-arrastre-${i}` : undefined}
          onStartShouldSetResponderCapture={(e) => {
            inicio.current = { i, x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
            return false;
          }}
          onMoveShouldSetResponderCapture={(e) => {
            const origen = inicio.current;
            if (!origen || origen.i !== i || !arrastrable(i)) return false;
            return (
              Math.hypot(e.nativeEvent.pageX - origen.x, e.nativeEvent.pageY - origen.y) >
              UMBRAL_ARRASTRE
            );
          }}
          onResponderGrant={() => {
            setArrastrado(i);
            onDragMarker?.(i);
          }}
          onResponderMove={(e) => {
            const origen = inicio.current;
            if (!origen) return;
            dx.setValue(e.nativeEvent.pageX - origen.x);
            dy.setValue(e.nativeEvent.pageY - origen.y);
          }}
          onResponderRelease={(e) => soltar(i, e)}
          onResponderTerminationRequest={() => false}
          onResponderTerminate={terminar}
          style={[
            styles.markerWrap,
            { left: m.x * width - MARKER / 2, top: m.y * height - MARKER / 2 },
            arrastrado === i
              ? { zIndex: 10, elevation: 4, transform: [{ translateX: dx }, { translateY: dy }] }
              : null,
          ]}
        >
          <Pressable
            testID={testID ? `${testID}-marker-${i}` : undefined}
            accessibilityRole="button"
            accessibilityLabel={m.accessibilityLabel}
            accessibilityState={{ selected: Boolean(m.selected) }}
            onPress={onPressMarker ? () => onPressMarker(i) : undefined}
            style={[
              styles.marker,
              {
                backgroundColor: m.selected ? palette.primary : palette.surface,
                borderColor: m.selected ? palette.onBrand : palette.brand,
              },
            ]}
          >
            <AppText
              variant="caption"
              style={[styles.markerText, { color: m.selected ? palette.onPrimary : palette.text }]}
            >
              {m.label}
            </AppText>
          </Pressable>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', position: 'relative' },
  markerWrap: { position: 'absolute', width: MARKER, height: MARKER },
  marker: {
    width: MARKER,
    height: MARKER,
    borderRadius: MARKER / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerText: { fontWeight: '700' },
});
