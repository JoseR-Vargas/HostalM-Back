import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import {
  borrarComprobante,
  leerComprobante,
} from '../comprobantes/comprobantes.storage';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';
import { borrarContrato } from './contratos.storage';
import { InquilinosService } from './inquilinos.service';
import { Inquilino } from './schemas/inquilino.schema';

jest.mock('../comprobantes/comprobantes.storage', () => ({
  leerComprobante: jest.fn(),
  borrarComprobante: jest.fn(),
}));
jest.mock('./contratos.storage', () => ({
  ...jest.requireActual<object>('./contratos.storage'),
  borrarContrato: jest.fn(),
}));
const leer = jest.mocked(leerComprobante);
const borrarRec = jest.mocked(borrarComprobante);
const borrarCon = jest.mocked(borrarContrato);

type Rec = {
  _id: Types.ObjectId;
  inquilino: Types.ObjectId;
  tipo: string;
  periodo: string;
  enviadoEn: Date;
  archivoId: Types.ObjectId;
  messageId: string;
};
const VIG = new Types.ObjectId();
const CER = new Types.ObjectId();
const OTRO = new Types.ObjectId();
const UNI = new Types.ObjectId();
let recs: Rec[] = [];
const mk = (inq: Types.ObjectId, tipo: string, i: number): Rec => ({
  _id: new Types.ObjectId(),
  inquilino: inq,
  tipo,
  periodo: `P${i}`,
  enviadoEn: new Date(2026, 0, i),
  archivoId: new Types.ObjectId(),
  messageId: 'm',
});
type Filtro = Record<string, unknown>;
type Consulta = {
  select: () => Consulta;
  sort: (s?: Record<string, number>) => Consulta;
  limit: (n?: number) => Consulta;
  lean: () => Promise<unknown>;
};
/** Matches a filter of plain values and `{ $in: [...] }`, comparing as strings. */
const match = (r: Rec, f: Filtro) =>
  Object.entries(f).every(([k, v]) => {
    const campo = String((r as unknown as Record<string, unknown>)[k]);
    const enLista = (v as { $in?: unknown[] } | null)?.$in;
    return enLista
      ? enLista.some((x) => String(x) === campo)
      : campo === String(v);
  });
const comprobanteModel = {
  find: jest.fn((f: Filtro) => {
    let rows = recs.filter((r) => match(r, f));
    let lim = Infinity;
    const q: Consulta = {
      select: () => q,
      sort: (s) => {
        if (s?.enviadoEn === -1)
          rows = [...rows].sort((a, b) => +b.enviadoEn - +a.enviadoEn);
        return q;
      },
      limit: (n) => {
        lim = n ?? Infinity;
        return q;
      },
      lean: () => Promise.resolve(rows.slice(0, lim)),
    };
    return q;
  }),
  findOne: jest.fn((f: Filtro) => ({
    lean: () => Promise.resolve(recs.find((r) => match(r, f)) ?? null),
  })),
  deleteMany: jest.fn((f: Filtro) => {
    const n = recs.length;
    recs = recs.filter((r) => !match(r, f));
    return Promise.resolve({ deletedCount: n - recs.length });
  }),
};
const emptyQ = () => {
  const q: Consulta = {
    select: () => q,
    sort: () => q,
    limit: () => q,
    lean: () => Promise.resolve([]),
  };
  return q;
};
let vigente: Record<string, unknown> | null;
const inquilinoModel = {
  db: { d: 1 },
  findOne: jest.fn(() => ({ lean: () => Promise.resolve(vigente) })),
  findById: jest.fn(),
  find: jest.fn(),
  deleteMany: jest.fn(),
  deleteOne: jest.fn(),
};
const userModel = { deleteOne: jest.fn() };

describe('InquilinosService sent receipts flow (SPEC 19)', () => {
  let s: InquilinosService;
  beforeEach(async () => {
    jest.clearAllMocks();
    const m = await Test.createTestingModule({
      providers: [
        InquilinosService,
        { provide: getModelToken(Inquilino.name), useValue: inquilinoModel },
        { provide: getModelToken(Unidad.name), useValue: {} },
        { provide: getModelToken(Sede.name), useValue: {} },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(Voucher.name), useValue: { find: emptyQ } },
        {
          provide: getModelToken(CalculoMedidor.name),
          useValue: { find: emptyQ },
        },
        {
          provide: getModelToken(ComprobanteEnviado.name),
          useValue: comprobanteModel,
        },
      ],
    }).compile();
    s = m.get(InquilinosService);
    vigente = { _id: VIG, unidad: UNI, fechaSalida: null };
    recs = [
      ...Array.from({ length: 12 }, (_, i) => mk(VIG, 'pago', i + 1)),
      mk(VIG, 'servicios', 1),
      mk(VIG, 'servicios', 3),
      mk(CER, 'pago', 30),
      mk(OTRO, 'servicios', 31),
    ];
    leer.mockResolvedValue(Buffer.from('%PDF'));
  });
  it('cargas: by type, max 10, desc, only 3 fields, excludes closed/other stays', async () => {
    const c = await s.cargasDeEstadia('1', 'a@x');
    expect(c.recibosAlquiler).toHaveLength(10);
    expect(c.recibosAlquiler.map((r) => r.periodo)).toEqual([
      'P12',
      'P11',
      'P10',
      'P9',
      'P8',
      'P7',
      'P6',
      'P5',
      'P4',
      'P3',
    ]);
    expect(c.recibosServicios.map((r) => r.periodo)).toEqual(['P3', 'P1']);
    for (const r of [...c.recibosAlquiler, ...c.recibosServicios])
      expect(Object.keys(r).sort()).toEqual(['_id', 'enviadoEn', 'periodo']);
  });
  it('cargas: pending / no stay / empty DNI -> empty lists', async () => {
    vigente = { _id: VIG, unidad: null, fechaSalida: null };
    expect((await s.cargasDeEstadia('1', 'a@x')).recibosAlquiler).toEqual([]);
    vigente = null;
    const c = await s.cargasDeEstadia('1', 'a@x');
    expect([c.recibosAlquiler, c.recibosServicios]).toEqual([[], []]);
    expect((await s.cargasDeEstadia('', 'a@x')).recibosServicios).toEqual([]);
  });
  it('archivo: own receipt OK; closed stay / other stay / pending / bad id -> 404', async () => {
    const own = recs[0];
    const closed = recs.find((r) => String(r.inquilino) === String(CER))!;
    const other = recs.find((r) => String(r.inquilino) === String(OTRO))!;
    await expect(
      s.reciboDeCuenta('1', 'a@x', String(own._id)),
    ).resolves.toMatchObject({ nombre: `recibo-${String(own._id)}.pdf` });
    expect(leer).toHaveBeenCalledWith(inquilinoModel.db, own.archivoId);
    for (const id of [
      String(closed._id),
      String(other._id),
      String(new Types.ObjectId()),
      'x',
      '',
      '../etc',
      'ABCDEFabcdef012345678901'.slice(0, 23),
    ])
      await expect(s.reciboDeCuenta('1', 'a@x', id)).rejects.toMatchObject({
        status: 404,
        message: 'Recibo no encontrado',
      });
    vigente = { _id: VIG, unidad: null, fechaSalida: null };
    await expect(
      s.reciboDeCuenta('1', 'a@x', String(own._id)),
    ).rejects.toMatchObject({ status: 404 });
  });
  it('borrar with DNI: receipts of all DNI stays + files, before docs; restartable after a file failure', async () => {
    inquilinoModel.findById.mockResolvedValue({
      _id: VIG,
      dniNormalizado: '1',
      fechaSalida: null,
    });
    inquilinoModel.find.mockReturnValue({
      lean: () =>
        Promise.resolve([
          { _id: VIG, contrato: null },
          { _id: CER, contrato: { fileId: new Types.ObjectId() } },
        ]),
    });
    inquilinoModel.deleteMany.mockResolvedValue({ deletedCount: 1 });
    inquilinoModel.deleteOne.mockResolvedValue({ deletedCount: 1 });
    userModel.deleteOne.mockResolvedValue({ deletedCount: 1 });
    let n = 0;
    borrarRec.mockImplementation(() =>
      ++n === 5 ? Promise.reject(new Error('net')) : Promise.resolve(),
    );
    await expect(s.borrar(String(VIG))).rejects.toThrow('net');
    expect(userModel.deleteOne).not.toHaveBeenCalled();
    expect(recs).toHaveLength(16);
    borrarRec.mockResolvedValue(undefined);
    await expect(s.borrar(String(VIG))).resolves.toEqual({
      estadiasBorradas: 2,
      cuentaBorrada: true,
    });
    expect(recs.map((r) => String(r.inquilino))).toEqual([String(OTRO)]);
    expect(borrarCon).toHaveBeenCalledTimes(2);
  });
  it('borrar without DNI: only current stay receipts', async () => {
    inquilinoModel.findById.mockResolvedValue({
      _id: VIG,
      dniNormalizado: undefined,
      fechaSalida: null,
    });
    inquilinoModel.find.mockReturnValue({
      lean: () => Promise.resolve([{ _id: VIG, contrato: null }]),
    });
    inquilinoModel.deleteOne.mockResolvedValue({ deletedCount: 1 });
    await s.borrar(String(VIG));
    expect(inquilinoModel.find).toHaveBeenCalledWith(
      { _id: VIG },
      { contrato: 1 },
    );
    expect(new Set(recs.map((r) => String(r.inquilino)))).toEqual(
      new Set([String(CER), String(OTRO)]),
    );
    expect(inquilinoModel.deleteMany).not.toHaveBeenCalled();
    expect(userModel.deleteOne).not.toHaveBeenCalled();
  });
});
