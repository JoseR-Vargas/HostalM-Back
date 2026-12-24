import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import {
  calcularMedicion,
  mesArgentina,
  rangoMesArgentina,
  PRECIO_KWH,
  resolverAnterior,
} from './cadena';

describe('mesArgentina', () => {
  it('uses the Argentina calendar month, not UTC', () => {
    // 23:30 on Dec 31 in Argentina is already Jan 1 in UTC.
    expect(mesArgentina(new Date('2027-01-01T02:30:00.000Z'))).toBe('2026-12');
    expect(mesArgentina(new Date('2027-01-01T03:00:00.000Z'))).toBe('2027-01');
    expect(mesArgentina(new Date('2026-03-15T12:00:00.000Z'))).toBe('2026-03');
  });
});

describe('rangoMesArgentina', () => {
  it('gives the UTC bounds of an Argentina month (UTC-3)', () => {
    expect(rangoMesArgentina('2026-12')).toEqual({
      desde: new Date('2026-12-01T03:00:00.000Z'),
      hasta: new Date('2027-01-01T03:00:00.000Z'),
    });
  });
});

describe('resolverAnterior', () => {
  const ULTIMA = {
    _id: new Types.ObjectId(),
    medicionActual: 2.45,
    fechaRegistro: new Date('2026-12-20T14:03:00.000Z'),
  };
  const CORRECCION = {
    valor: 3.1,
    motivo: 'Lectura mal cargada',
    fecha: new Date('2026-12-22T10:00:00.000Z'),
  };

  it('is the initial reading when the stay has no readings and no correction', () => {
    expect(resolverAnterior(null, null)).toEqual({
      inicial: true,
      medicionAnterior: null,
      origen: 'inicial',
      fecha: null,
      medicionPrevia: null,
    });
  });

  it('chains to the current reading of the last record', () => {
    expect(resolverAnterior(null, ULTIMA)).toEqual({
      inicial: false,
      medicionAnterior: 2.45,
      origen: 'previa',
      fecha: ULTIMA.fechaRegistro,
      medicionPrevia: ULTIMA._id,
    });
  });

  it('an admin correction wins over the last record', () => {
    expect(resolverAnterior(CORRECCION, ULTIMA)).toEqual({
      inicial: false,
      medicionAnterior: 3.1,
      origen: 'correccion',
      fecha: CORRECCION.fecha,
      medicionPrevia: null,
    });
    expect(resolverAnterior(CORRECCION, null).origen).toBe('correccion');
  });
});

describe('calcularMedicion', () => {
  const FOTOS = { fotoAnterior: true, fotoActual: true };
  const inicial = resolverAnterior(null, null);
  const encadenada = resolverAnterior(null, {
    _id: new Types.ObjectId(),
    medicionActual: 2.45,
    fechaRegistro: new Date(),
  });

  const falla = (fn: () => unknown, message: string) =>
    expect(fn).toThrow(new BadRequestException(message));

  it('the initial reading takes the anterior from the body and needs both photos', () => {
    expect(
      calcularMedicion(
        inicial,
        { medicionAnterior: '0', medicionActual: '2.45' },
        FOTOS,
      ),
    ).toEqual({
      medicionAnterior: 0,
      medicionActual: 2.45,
      consumoCalculado: 2.45,
      montoTotal: 1076.19,
      precioKWH: PRECIO_KWH,
    });
    falla(
      () => calcularMedicion(inicial, { medicionActual: '2.45' }, FOTOS),
      'Ingresá la medición inicial',
    );
    falla(
      () =>
        calcularMedicion(
          inicial,
          { medicionAnterior: '0', medicionActual: '2.45' },
          { fotoAnterior: false, fotoActual: true },
        ),
      'Subí la foto de la medición inicial',
    );
  });

  it('a chained reading ignores the body anterior and the anterior photo', () => {
    expect(
      calcularMedicion(
        encadenada,
        { medicionAnterior: '4.40', medicionActual: '4.48' },
        { fotoAnterior: false, fotoActual: true },
      ),
    ).toEqual({
      medicionAnterior: 2.45,
      medicionActual: 4.48,
      consumoCalculado: 2.03,
      montoTotal: 891.7,
      precioKWH: PRECIO_KWH,
    });
  });

  it('always needs the current reading and its photo', () => {
    falla(
      () => calcularMedicion(encadenada, {}, FOTOS),
      'Medición actual es requerida',
    );
    falla(
      () => calcularMedicion(encadenada, { medicionActual: 'abc' }, FOTOS),
      'Medición actual es requerida',
    );
    falla(
      () =>
        calcularMedicion(
          encadenada,
          { medicionActual: '5' },
          { fotoAnterior: true, fotoActual: false },
        ),
      'Subí la foto de la medición actual',
    );
  });

  it('rejects a current reading below the anterior and accepts an equal one with zero consumption', () => {
    falla(
      () => calcularMedicion(encadenada, { medicionActual: '2.40' }, FOTOS),
      'La medición actual no puede ser menor que la anterior (2.45)',
    );
    expect(
      calcularMedicion(encadenada, { medicionActual: '2.45' }, FOTOS),
    ).toMatchObject({ consumoCalculado: 0, montoTotal: 0 });
  });

  it.each([['1e3'], ['0x10'], ['Infinity'], ['2.'], ['.5'], ['2.4.5']])(
    'rejects %p as a reading (only digits with one decimal point or comma)',
    (valor) => {
      falla(
        () => calcularMedicion(encadenada, { medicionActual: valor }, FOTOS),
        'Medición actual es requerida',
      );
    },
  );

  it('accepts a decimal comma and rejects negative readings', () => {
    expect(
      calcularMedicion(encadenada, { medicionActual: '3,45' }, FOTOS),
    ).toMatchObject({ medicionActual: 3.45, consumoCalculado: 1 });
    falla(
      () =>
        calcularMedicion(
          inicial,
          { medicionAnterior: '-1', medicionActual: '2' },
          FOTOS,
        ),
      'Ingresá la medición inicial',
    );
  });
});
