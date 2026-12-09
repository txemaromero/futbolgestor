import type { AccionAuditoria, RegistroAuditoria } from '../../models';
import { coincideBusqueda } from '../texto';

/**
 * Auditoría (§8.2, §14): listado filtrable de cambios (quién, qué y cuándo) y resúmenes
 * legibles de las acciones del coordinador. El resumen guarda nombres propios, no textos
 * traducibles, para que se lea igual en cualquier idioma.
 */
export const ACCIONES_AUDITORIA: readonly AccionAuditoria[] = [
  'alta_club',
  'aprobacion_solicitud',
  'rechazo_solicitud',
  'asignacion_jugadores',
  'asignacion_staff',
  'excepcion_edad',
  'excepcion_genero',
  'cambio_roles',
  'bloqueo_persona',
  'vinculo_familiar',
  'cierre_acta',
  'correccion_acta',
  'acceso_documento',
  'descarga_documento',
  'cambio_ultima_hora',
  'cancelacion_evento',
  'otro',
];

export const MAX_RESUMEN = 500;

export interface FiltrosAuditoria {
  texto: string;
  accion: AccionAuditoria | null;
  /** Solo registros desde esta fecha (inclusive). */
  desde: Date | null;
}

export const FILTROS_AUDITORIA_VACIOS: Readonly<FiltrosAuditoria> = {
  texto: '',
  accion: null,
  desde: null,
};

/** Más recientes primero; el texto busca en el actor, la entidad y el resumen. */
export function filtrarAuditoria(
  registros: readonly RegistroAuditoria[],
  filtros: FiltrosAuditoria,
  nombreActor: (actorUid: string) => string = (u) => u,
): RegistroAuditoria[] {
  return registros
    .filter((r) => {
      if (filtros.accion && r.accion !== filtros.accion) return false;
      if (filtros.desde && (!r.timestamp || r.timestamp < filtros.desde)) return false;
      return coincideBusqueda(filtros.texto, nombreActor(r.actor_uid), r.entidad, r.resumen);
    })
    .sort((a, b) => (b.timestamp?.getTime() ?? Infinity) - (a.timestamp?.getTime() ?? Infinity));
}

function recortar(texto: string): string {
  return texto.length > MAX_RESUMEN ? `${texto.slice(0, MAX_RESUMEN - 1)}…` : texto;
}

/** «Infantil A: + Ana López, Luis Pérez · − Marta Gil» (máx. 500 caracteres). */
export function resumenCambios(
  titulo: string,
  anadidos: readonly string[],
  quitados: readonly string[],
): string {
  const partes = [
    anadidos.length > 0 ? `+ ${anadidos.join(', ')}` : '',
    quitados.length > 0 ? `− ${quitados.join(', ')}` : '',
  ].filter(Boolean);
  return recortar(partes.length > 0 ? `${titulo}: ${partes.join(' · ')}` : titulo);
}

export function resumenTexto(texto: string): string {
  return recortar(texto);
}
