/**
 * Actividad demo para las estadísticas (§16, Fase 8), encima del Club Demo:
 *
 *   npm run emulators                                   # en otra terminal
 *   npx tsx scripts/seed-demo-club.ts --emulator
 *   npx tsx scripts/backfill-demo-activity.ts --emulator \
 *     --club-id=demo-club-2025 --team-uid=infantil-preferente --days=30
 *
 * Genera en los `days` días anteriores a hoy entrenamientos con asistencia, partidos de los
 * sábados con convocatoria y respuestas, incidencias y acta cerrada (estadísticas y sanciones
 * del dominio), formularios de bienestar y una lesión en seguimiento
 * (`scripts/lib/demo-actividad.ts`). Es idempotente (IDs deterministas) y solo escribe en los
 * emuladores. `npm run demo:export` guarda el resultado en `emulator-data/`.
 */
import { actividadDemo, DIAS_ACTIVIDAD_DEMO } from './lib/demo-actividad';
import { buildDemoDataset, DEMO_CLUB_ID, DEMO_TEAM_ID } from './lib/demo-dataset';
import { requireEmulator, writeDataset } from './lib/writer';

function opcion(argv: readonly string[], nombre: string): string | undefined {
  const prefijo = `--${nombre}=`;
  return argv.find((a) => a.startsWith(prefijo))?.slice(prefijo.length);
}

async function main(): Promise<void> {
  const argv = process.argv;
  requireEmulator(argv);
  const clubId = opcion(argv, 'club-id') ?? DEMO_CLUB_ID;
  const equipoUid = opcion(argv, 'team-uid') ?? DEMO_TEAM_ID;
  const dias = Number(opcion(argv, 'days') ?? DIAS_ACTIVIDAD_DEMO);
  if (clubId !== DEMO_CLUB_ID) {
    throw new Error(`Solo hay actividad demo para ${DEMO_CLUB_ID} (ejecuta antes el seed).`);
  }
  if (!Number.isInteger(dias) || dias < 1 || dias > 120) {
    throw new Error('--days debe ser un entero entre 1 y 120.');
  }
  const now = new Date();
  const { docs, resumen } = actividadDemo(buildDemoDataset(now).docs, {
    now,
    equipoUid,
    dias,
  });
  await writeDataset({ users: [], docs });
  console.log(
    `✔ ${clubId}/${equipoUid} (${dias} días): ${resumen.entrenamientos} entrenamientos, ` +
      `${resumen.partidos} partidos, ${resumen.bienestar} formularios de bienestar, ` +
      `${resumen.sanciones} sanciones · ${Object.keys(docs).length} documentos`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
