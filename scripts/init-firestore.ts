/**
 * Estructura mínima (§16) en los emuladores:
 *
 *   npx tsx scripts/init-firestore.ts --emulator
 *
 * Crea el usuario `coordinador.demo@futbolgestor.local` / `Futbolgestor123!` (email verificado),
 * su club «Mi club» con la temporada en curso activa y los sistemas de juego predefinidos.
 * Es idempotente.
 */
import { buildInitDataset, INIT_CLUB_ID, INIT_EMAIL, INIT_PASSWORD } from './lib/demo-dataset';
import { requireEmulator, writeDataset } from './lib/writer';

async function main(): Promise<void> {
  requireEmulator(process.argv);
  await writeDataset(buildInitDataset());
  console.log(`✔ ${INIT_CLUB_ID}: ${INIT_EMAIL} / ${INIT_PASSWORD}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
