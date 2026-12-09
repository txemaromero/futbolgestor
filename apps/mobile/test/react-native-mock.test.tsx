import { render, screen } from '@testing-library/react-native';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { describe, expect, it } from 'vitest';

import { TEXT_OUTSIDE_TEXT_ERROR } from './mocks/react-native.mjs';

/** El mock de React Native debe ser tan estricto como un dispositivo (§15). */
describe('mock estricto de react-native', () => {
  it.each([
    ['View', () => <View>{'texto suelto'}</View>],
    ['ScrollView', () => <ScrollView>{'texto suelto'}</ScrollView>],
    ['Pressable', () => <Pressable>{'texto suelto'}</Pressable>],
    ['View (número)', () => <View>{42}</View>],
    [
      'View (fragmento)',
      () => (
        <View>
          <>{'texto en fragmento'}</>
        </View>
      ),
    ],
  ])('%s lanza si recibe texto crudo', async (_name, Component) => {
    await expect(render(<Component />)).rejects.toThrow(TEXT_OUTSIDE_TEXT_ERROR);
  });

  it('acepta texto dentro de <Text>, también anidado en contenedores', async () => {
    await render(
      <ScrollView>
        <View>
          <Pressable>
            <Text>Correcto</Text>
          </Pressable>
        </View>
      </ScrollView>,
    );
    expect(screen.getByText('Correcto')).toBeOnTheScreen();
  });

  it('un Pressable deshabilitado no dispara onPress', async () => {
    const { fireEvent } = await import('@testing-library/react-native');
    let pressed = 0;
    await render(
      <Pressable testID="btn-disabled" disabled onPress={() => (pressed += 1)}>
        <Text>No</Text>
      </Pressable>,
    );
    await fireEvent.press(screen.getByTestId('btn-disabled'));
    expect(pressed).toBe(0);
  });
});
