import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { RefObject } from 'react';
import { Share, type HostInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { AppError } from '../domain/errors';

/**
 * Compartir con la hoja nativa (WhatsApp, correo…):
 * - texto: «Recordar a pendientes» (§8.4) mientras no hay push;
 * - estadísticas como imagen (`react-native-view-shot` + `expo-sharing`) o como PDF
 *   (`expo-print` + `expo-sharing`), §8.8.
 */
export async function compartirTexto(mensaje: string): Promise<boolean> {
  const resultado = await Share.share({ message: mensaje });
  return resultado.action === Share.sharedAction;
}

async function compartirFichero(
  uri: string,
  opciones: { mimeType: string; UTI: string; dialogTitle: string },
): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new AppError('config', 'estadisticas.compartir.noDisponible');
  }
  await Sharing.shareAsync(uri, opciones);
}

/** Captura la vista como PNG y la comparte. */
export async function compartirImagen(
  vista: RefObject<HostInstance | null>,
  titulo: string,
): Promise<void> {
  if (!vista.current) throw new AppError('invalid-data', 'estadisticas.compartir.error');
  const uri = await captureRef(vista, { format: 'png', quality: 1, result: 'tmpfile' });
  await compartirFichero(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: titulo });
}

/** Genera un PDF a partir del HTML del informe y lo comparte. */
export async function compartirPdf(html: string, titulo: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  await compartirFichero(uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: titulo,
  });
}
