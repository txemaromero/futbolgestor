import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/**
 * Selección y compresión de imágenes (§8.1 perfil: cámara o galería, recorte cuadrado y
 * compresión a ≤ 512 px).
 */
export type ImageSource = 'camera' | 'library';

export type PickImageResult =
  { status: 'picked'; uri: string } | { status: 'cancelled' } | { status: 'denied' };

export const AVATAR_MAX_SIZE = 512;

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: true,
  aspect: [1, 1],
  quality: 0.9,
};

export async function pickSquareImage(source: ImageSource): Promise<PickImageResult> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return { status: 'denied' };

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(PICKER_OPTIONS)
      : await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? { status: 'picked', uri: asset.uri } : { status: 'cancelled' };
}

/**
 * Reduce la imagen a 512 px de ancho como máximo y la guarda comprimida: JPEG para fotos y
 * PNG (con transparencia) para el escudo del club.
 */
export async function compressAvatar(
  uri: string,
  width?: number,
  format: 'jpeg' | 'png' = 'jpeg',
): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  if (!width || width > AVATAR_MAX_SIZE) context.resize({ width: AVATAR_MAX_SIZE });
  const image = await context.renderAsync();
  const saved = await image.saveAsync(
    format === 'png' ? { format: SaveFormat.PNG } : { compress: 0.8, format: SaveFormat.JPEG },
  );
  return saved.uri;
}
