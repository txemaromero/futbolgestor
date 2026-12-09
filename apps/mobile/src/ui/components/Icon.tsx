// Solo la familia Ionicons (RNF-001): el índice del paquete arrastra las 19 (~3,6 MB de fuentes).
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

export type IconName = ComponentProps<typeof Ionicons>['name'];

interface IconProps {
  name: IconName;
  size?: number;
  color: string;
  /** Si el icono transmite información, su texto accesible (§10). Si no, es decorativo. */
  accessibilityLabel?: string;
  testID?: string;
}

export function Icon({ name, size = 24, color, accessibilityLabel, testID }: IconProps) {
  return (
    <Ionicons
      name={name}
      size={size}
      color={color}
      testID={testID}
      accessible={Boolean(accessibilityLabel)}
      accessibilityLabel={accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
    />
  );
}
