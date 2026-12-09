/**
 * Club Demo (§16) en los emuladores:
 *
 *   npm run emulators            # en otra terminal
 *   npx tsx scripts/seed-demo-club.ts --emulator
 *
 * Crea «Club Demo» (`demo-club-2025`) con escudo y equipaciones, las temporadas 2024/25
 * (cerrada) y 2025/26 (activa), 4 categorías, divisiones, 4 equipos de 16–18 jugadores
 * (incluido `infantil-preferente`) con entrenador y ayudante, familias vinculadas, recursos y
 * sistemas de juego. Usuarios (contraseña `A123456789`): coordinador, entrenador, ayudante,
 * jugador1, jugador2, familiar1, familiar2 y multirol `@demo.com`. También tres documentos
 * médicos con su PDF en Storage (uno caducado y otro a punto de caducar). Es idempotente.
 */
import { buildDemoDataset, DEMO_CLUB_ID, DEMO_PASSWORD } from './lib/demo-dataset';
import { requireEmulator, writeDataset } from './lib/writer';

async function main(): Promise<void> {
  requireEmulator(process.argv);
  const dataset = buildDemoDataset();
  await writeDataset(dataset);
  console.log(
    `✔ ${DEMO_CLUB_ID}: ${Object.keys(dataset.docs).length} documentos y ${Object.keys(dataset.files ?? {}).length} ficheros`,
  );
  for (const u of dataset.users) console.log(`  ${u.email} / ${DEMO_PASSWORD}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
