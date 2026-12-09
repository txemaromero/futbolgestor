/**
 * Tipos comunes del modelo de dominio (§6).
 *
 * En el modelo, las fechas son `Date`. En Firestore se guardan como `Timestamp`, y la
 * conversión la hacen los servicios (ADR-0012). Los timestamps de servidor pendientes de
 * confirmar llegan como `null` en las escrituras locales, de ahí `Date | null`.
 */

/** Campos de auditoría presentes en todos los documentos de dominio (§5). */
export interface AuditFields {
  creado_en: Date | null;
  /** UID de Auth de quien creó el documento. */
  creado_por: string;
  actualizado_en: Date | null;
  /** UID de Auth de quien hizo la última modificación. */
  actualizado_por: string;
  /** Borrado lógico: fecha del borrado o `null` si está vigente. */
  eliminado_en: Date | null;
  eliminado_por: string | null;
}

export const AUDIT_FIELD_KEYS = [
  'creado_en',
  'creado_por',
  'actualizado_en',
  'actualizado_por',
  'eliminado_en',
  'eliminado_por',
] as const satisfies readonly (keyof AuditFields)[];

/** Documento de dominio: datos + ID del documento (`uid`) + auditoría. */
export interface Entity extends AuditFields {
  uid: string;
}

/** Datos para crear una entidad (sin `uid` ni auditoría, que añade el servicio). */
export type NewEntity<T extends Entity> = Omit<T, 'uid' | keyof AuditFields>;

/** Cambios parciales de una entidad. */
export type EntityPatch<T extends Entity> = Partial<NewEntity<T>>;
