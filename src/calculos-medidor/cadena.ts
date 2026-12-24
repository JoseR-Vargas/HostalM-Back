import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';

/**
 * Meter-reading chain of a stay (SPEC 17): the first reading of a stay is the initial one; every
 * later reading takes the current reading of the previous one as its anterior, unless the admin
 * set a correction. Pure helpers, so the rules can be tested without a database.
 */

/** Price per kWh used for the amount (it was a frontend constant before SPEC 17). */
export const PRECIO_KWH = 439.26;

/** The hostal's calendar: one reading per month is counted in Argentina time. */
const ZONA_HORARIA = 'America/Argentina/Cordoba';

export type OrigenAnterior = 'inicial' | 'previa' | 'correccion';

export interface LecturaCorregida {
  valor: number;
  motivo: string;
  fecha: Date;
}

/** The last reading of the stay, as far as the chain needs it. */
export interface UltimaMedicion {
  _id: Types.ObjectId;
  medicionActual: number;
  fechaRegistro: Date;
}

export interface AnteriorResuelta {
  inicial: boolean;
  medicionAnterior: number | null;
  origen: OrigenAnterior;
  fecha: Date | null;
  medicionPrevia: Types.ObjectId | null;
}

export interface MedicionCalculada {
  medicionAnterior: number;
  medicionActual: number;
  consumoCalculado: number;
  montoTotal: number;
  precioKWH: number;
}

/** 'AAAA-MM' of a date in Argentina time. */
export function mesArgentina(fecha: Date): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_HORARIA,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(fecha);
  const anio = partes.find((p) => p.type === 'year')?.value;
  const mes = partes.find((p) => p.type === 'month')?.value;
  return `${anio}-${mes}`;
}

/**
 * UTC bounds of an Argentina month ('AAAA-MM'). Argentina is UTC-3 all year (no daylight saving),
 * so the month starts at 03:00 UTC of its first day.
 */
export function rangoMesArgentina(mes: string): { desde: Date; hasta: Date } {
  const [anio, numero] = mes.split('-').map(Number);
  const siguiente =
    numero === 12
      ? `${anio + 1}-01`
      : `${anio}-${String(numero + 1).padStart(2, '0')}`;
  return {
    desde: new Date(`${mes}-01T03:00:00.000Z`),
    hasta: new Date(`${siguiente}-01T03:00:00.000Z`),
  };
}

/** Picks the anterior: an admin correction, else the last reading, else the initial reading. */
export function resolverAnterior(
  correccion: LecturaCorregida | null,
  ultima: UltimaMedicion | null,
): AnteriorResuelta {
  if (correccion) {
    return {
      inicial: false,
      medicionAnterior: correccion.valor,
      origen: 'correccion',
      fecha: correccion.fecha,
      medicionPrevia: null,
    };
  }
  if (ultima) {
    return {
      inicial: false,
      medicionAnterior: ultima.medicionActual,
      origen: 'previa',
      fecha: ultima.fechaRegistro,
      medicionPrevia: ultima._id,
    };
  }
  return {
    inicial: true,
    medicionAnterior: null,
    origen: 'inicial',
    fecha: null,
    medicionPrevia: null,
  };
}

/** A non-negative reading typed with a decimal point or comma, or null. */
function lectura(valor: unknown): number | null {
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  // Only digits with an optional decimal part: `Number()` alone would take '1e3' or '0x10'.
  if (!/^\d+(?:[.,]\d+)?$/.test(texto)) return null;
  return Number(texto.replace(',', '.'));
}

const dosDecimales = (n: number) => Math.round(n * 100) / 100;

/**
 * Validates an upload against the resolved anterior and computes consumption and amount on the
 * server. On a chained reading the body anterior and the anterior photo are ignored.
 */
export function calcularMedicion(
  anterior: AnteriorResuelta,
  body: { medicionAnterior?: unknown; medicionActual?: unknown },
  fotos: { fotoAnterior: boolean; fotoActual: boolean },
): MedicionCalculada {
  const medicionActual = lectura(body.medicionActual);
  if (medicionActual === null) {
    throw new BadRequestException('Medición actual es requerida');
  }

  let medicionAnterior: number;
  if (anterior.inicial) {
    const inicial = lectura(body.medicionAnterior);
    if (inicial === null) {
      throw new BadRequestException('Ingresá la medición inicial');
    }
    if (!fotos.fotoAnterior) {
      throw new BadRequestException('Subí la foto de la medición inicial');
    }
    medicionAnterior = inicial;
  } else {
    medicionAnterior = anterior.medicionAnterior ?? 0;
  }

  if (!fotos.fotoActual) {
    throw new BadRequestException('Subí la foto de la medición actual');
  }
  if (medicionActual < medicionAnterior) {
    throw new BadRequestException(
      `La medición actual no puede ser menor que la anterior (${medicionAnterior})`,
    );
  }

  const consumoCalculado = dosDecimales(medicionActual - medicionAnterior);
  return {
    medicionAnterior,
    medicionActual,
    consumoCalculado,
    montoTotal: dosDecimales(consumoCalculado * PRECIO_KWH),
    precioKWH: PRECIO_KWH,
  };
}
