import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';
import {
  borrarContrato,
  guardarContrato,
  leerContrato,
} from './contratos.storage';
import { InquilinosService } from './inquilinos.service';
import { Inquilino } from './schemas/inquilino.schema';
import { borrarComprobante } from '../comprobantes/comprobantes.storage';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';

jest.mock('../comprobantes/comprobantes.storage', () => ({
  borrarComprobante: jest.fn(),
  leerComprobante: jest.fn(),
}));
const borrarRecibo = jest.mocked(borrarComprobante);

jest.mock('./contratos.storage', () => ({
  ...jest.requireActual<object>('./contratos.storage'),
  guardarContrato: jest.fn(),
  leerContrato: jest.fn(),
  borrarContrato: jest.fn(),
}));
const guardar = jest.mocked(guardarContrato);
const leer = jest.mocked(leerContrato);
const borrarArchivo = jest.mocked(borrarContrato);

const SIN_CONTRATO = 'Todavía no hay contrato cargado';
const VENCIMIENTO_ANTERIOR =
  'El vencimiento del contrato debe ser posterior a la fecha de registro';

/** A loaded mongoose document: plain fields plus a `save` that resolves to itself. */
function doc<T extends object>(fields: T) {
  const document = { ...fields, save: jest.fn() };
  document.save.mockResolvedValue(document);
  return document;
}

const ID = new Types.ObjectId().toString();
const estadia = (fields: Record<string, unknown> = {}) =>
  doc({
    _id: ID,
    nombre: 'Jennifer',
    apellido: 'Martínez',
    dni: '12.345.678',
    dniNormalizado: '12345678',
    email: 'jennifer@example.com',
    sede: new Types.ObjectId(),
    unidad: new Types.ObjectId(),
    fechaEntrada: new Date('2026-12-01T00:00:00.000Z'),
    fechaSalida: null,
    fechaVencimientoContrato: null as Date | null,
    contrato: null as {
      fileId: Types.ObjectId;
      tamano: number;
      subidoEn: Date;
    } | null,
    ...fields,
  });

/** A mongoose query: chainable `sort`, resolved by `lean`. */
interface FakeQuery {
  sort: jest.Mock<FakeQuery>;
  lean: jest.Mock<Promise<unknown>>;
}
const query = (value: unknown): FakeQuery => {
  const q: FakeQuery = {
    sort: jest.fn((): FakeQuery => q),
    lean: jest.fn(() => Promise.resolve(value)),
  };
  return q;
};

const SUBIDO_EN = new Date('2026-12-23T10:00:00.000Z');
const conContrato = {
  fechaVencimientoContrato: new Date('2027-12-01T00:00:00.000Z'),
  contrato: { fileId: new Types.ObjectId(), tamano: 2048, subidoEn: SUBIDO_EN },
};

describe('InquilinosService — contract (SPEC 17)', () => {
  let service: InquilinosService;
  const inquilinoModel = {
    // The GridFS helpers receive the stay model's connection.
    db: { name: 'connection' },
    findById: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    exists: jest.fn(),
    deleteOne: jest.fn(),
    deleteMany: jest.fn(),
  };
  const userModel = {
    find: jest.fn(),
    findOne: jest.fn(),
    exists: jest.fn(),
    updateOne: jest.fn(),
    deleteOne: jest.fn(),
  };
  const unidadModel = { findById: jest.fn(), find: jest.fn() };
  const sedeModel = { findById: jest.fn(), find: jest.fn() };
  // SPEC 19: the tenant's sent receipts.
  const comprobanteModel = { find: jest.fn(), deleteMany: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        InquilinosService,
        { provide: getModelToken(Inquilino.name), useValue: inquilinoModel },
        { provide: getModelToken(Unidad.name), useValue: unidadModel },
        { provide: getModelToken(Sede.name), useValue: sedeModel },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(Voucher.name), useValue: {} },
        { provide: getModelToken(CalculoMedidor.name), useValue: {} },
        {
          provide: getModelToken(ComprobanteEnviado.name),
          useValue: comprobanteModel,
        },
      ],
    }).compile();
    service = moduleRef.get(InquilinosService);
    comprobanteModel.find.mockReturnValue(query([]));
    comprobanteModel.deleteMany.mockResolvedValue({ deletedCount: 0 });
  });

  describe('actualizar: contract expiry (plan step 2)', () => {
    it('saves the expiry as midnight UTC', async () => {
      const inquilino = estadia();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await service.actualizar(ID, { fechaVencimientoContrato: '2027-12-01' });

      expect(inquilino.fechaVencimientoContrato).toEqual(
        new Date('2027-12-01T00:00:00.000Z'),
      );
      expect(inquilino.save).toHaveBeenCalled();
    });

    it('clears the expiry with null', async () => {
      const inquilino = estadia({
        fechaVencimientoContrato: new Date('2027-12-01T00:00:00.000Z'),
      });
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await service.actualizar(ID, { fechaVencimientoContrato: null });

      expect(inquilino.fechaVencimientoContrato).toBeNull();
      expect(inquilino.save).toHaveBeenCalled();
    });

    it.each([
      ['the same day as', '2026-12-01'],
      ['before', '2026-11-30'],
    ])(
      'answers 400 for an expiry %s the registration date, without saving',
      async (_caso, fecha) => {
        const inquilino = estadia();
        inquilinoModel.findById.mockResolvedValue(inquilino);

        const result = service.actualizar(ID, {
          fechaVencimientoContrato: fecha,
        });

        await expect(result).rejects.toThrow(
          new BadRequestException(VENCIMIENTO_ANTERIOR),
        );
        expect(inquilino.save).not.toHaveBeenCalled();
      },
    );

    it('answers 400 when the registration date moves onto or after a stored expiry', async () => {
      const inquilino = estadia({
        fechaVencimientoContrato: new Date('2027-01-10T00:00:00.000Z'),
      });
      inquilinoModel.findById.mockResolvedValue(inquilino);

      const result = service.actualizar(ID, { fechaEntrada: '2027-01-10' });

      await expect(result).rejects.toThrow(
        new BadRequestException(VENCIMIENTO_ANTERIOR),
      );
      expect(inquilino.save).not.toHaveBeenCalled();
    });

    it('still changes the registration date of a stay without expiry', async () => {
      const inquilino = estadia();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await service.actualizar(ID, { fechaEntrada: '2030-01-01' });

      expect(inquilino.fechaEntrada).toEqual(
        new Date('2030-01-01T00:00:00.000Z'),
      );
      expect(inquilino.fechaVencimientoContrato).toBeNull();
      expect(inquilino.save).toHaveBeenCalled();
    });
  });

  describe('listar and perfilPorDni: contract fields (plan step 3)', () => {
    const lean = (fields: Record<string, unknown>) => {
      // Plain lean objects, without the `save` of `doc`.
      const plain: Record<string, unknown> = { ...estadia(fields) };
      delete plain.save;
      return plain;
    };
    const sinRelaciones = () => {
      sedeModel.find.mockReturnValue(query([]));
      unidadModel.find.mockReturnValue(query([]));
      userModel.find.mockReturnValue(query([]));
    };

    it('lists the expiry as YYYY-MM-DD and the contract without its file id', async () => {
      inquilinoModel.find.mockReturnValue(query([lean(conContrato)]));
      sinRelaciones();

      const [fila] = await service.listar();

      expect(fila.fechaVencimientoContrato).toBe('2027-12-01');
      expect(fila.contrato).toEqual({ tamano: 2048, subidoEn: SUBIDO_EN });
      expect(JSON.stringify(fila)).not.toContain('fileId');
    });

    it('lists null expiry and contract for a stay without them, keeping the other fields', async () => {
      inquilinoModel.find.mockReturnValue(query([lean({})]));
      sinRelaciones();

      const [fila] = await service.listar();

      expect(fila).toMatchObject({
        nombre: 'Jennifer',
        dni: '12.345.678',
        fechaEntrada: new Date('2026-12-01T00:00:00.000Z'),
        estado: 'confirmado',
        fechaVencimientoContrato: null,
        contrato: null,
      });
    });

    it('returns the expiry and the contract (without file id) in the profile', async () => {
      inquilinoModel.findOne.mockReturnValue(query(lean(conContrato)));
      sedeModel.findById.mockReturnValue(query(null));
      unidadModel.findById.mockReturnValue(query(null));

      const perfil = await service.perfilPorDni(
        '12345678',
        'jennifer@example.com',
      );

      expect(perfil.fechaEntrada).toBe('2026-12-01');
      expect(perfil.fechaVencimientoContrato).toBe('2027-12-01');
      expect(perfil.contrato).toEqual({ tamano: 2048, subidoEn: SUBIDO_EN });
      expect(JSON.stringify(perfil)).not.toContain('fileId');
    });

    it('returns null expiry and contract in a profile without a current stay', async () => {
      inquilinoModel.findOne
        .mockReturnValueOnce(query(null))
        .mockReturnValueOnce(
          query(lean({ ...conContrato, fechaSalida: new Date() })),
        );

      const perfil = await service.perfilPorDni(
        '12345678',
        'jennifer@example.com',
      );

      expect(perfil).toMatchObject({
        estado: 'sin_estadia',
        fechaEntrada: null,
        fechaVencimientoContrato: null,
        contrato: null,
      });
    });
  });

  describe('subirContrato (plan step 5)', () => {
    const PDF = Buffer.from('%PDF-1.4 contrato');
    const NUEVO = new Types.ObjectId();

    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(SUBIDO_EN);
      guardar.mockResolvedValue(NUEVO);
      borrarArchivo.mockResolvedValue(undefined);
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('stores the first PDF of a confirmed stay and returns size and date', async () => {
      const inquilino = estadia();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      const result = await service.subirContrato(ID, PDF);

      expect(guardar).toHaveBeenCalledWith(inquilinoModel.db, PDF, '12345678');
      expect(inquilino.contrato).toEqual({
        fileId: NUEVO,
        tamano: PDF.length,
        subidoEn: SUBIDO_EN,
      });
      expect(inquilino.save).toHaveBeenCalled();
      expect(result).toEqual({ tamano: PDF.length, subidoEn: SUBIDO_EN });
      expect(borrarArchivo).not.toHaveBeenCalled();
    });

    it('accepts a pending stay (no unit)', async () => {
      const inquilino = estadia({ unidad: null });
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await service.subirContrato(ID, PDF);

      expect(inquilino.contrato).toMatchObject({ fileId: NUEVO });
    });

    it('replaces: uploads the new file, saves the stay, then deletes the old file', async () => {
      const inquilino = estadia(conContrato);
      const viejo = conContrato.contrato.fileId;
      const orden: string[] = [];
      guardar.mockImplementation(() => {
        orden.push('guardar');
        return Promise.resolve(NUEVO);
      });
      inquilino.save.mockImplementation(() => {
        orden.push('save');
        return Promise.resolve(inquilino);
      });
      borrarArchivo.mockImplementation(() => {
        orden.push('borrar');
        return Promise.resolve();
      });
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await service.subirContrato(ID, PDF);

      expect(orden).toEqual(['guardar', 'save', 'borrar']);
      expect(borrarArchivo).toHaveBeenCalledWith(inquilinoModel.db, viejo);
      expect(inquilino.contrato?.fileId).toBe(NUEVO);
    });

    it('still answers when deleting the old file fails (the orphan is only logged)', async () => {
      const inquilino = estadia(conContrato);
      inquilinoModel.findById.mockResolvedValue(inquilino);
      borrarArchivo.mockRejectedValue(new Error('connection lost'));

      await expect(service.subirContrato(ID, PDF)).resolves.toEqual({
        tamano: PDF.length,
        subidoEn: SUBIDO_EN,
      });
    });

    it('deletes the new file when saving the stay fails, keeping the old one', async () => {
      const inquilino = estadia(conContrato);
      inquilinoModel.findById.mockResolvedValue(inquilino);
      inquilino.save.mockRejectedValue(new Error('save failed'));
      borrarArchivo.mockResolvedValue(undefined);

      await expect(service.subirContrato(ID, PDF)).rejects.toThrow(
        'save failed',
      );
      expect(borrarArchivo).toHaveBeenCalledWith(inquilinoModel.db, NUEVO);
      expect(borrarArchivo).not.toHaveBeenCalledWith(
        inquilinoModel.db,
        conContrato.contrato.fileId,
      );
    });

    it('logs the new fileId when saving fails and the cleanup fails too', async () => {
      const inquilino = estadia(conContrato);
      inquilinoModel.findById.mockResolvedValue(inquilino);
      inquilino.save.mockRejectedValue(new Error('save failed'));
      borrarArchivo.mockRejectedValue(new Error('connection lost'));
      const logError = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await expect(service.subirContrato(ID, PDF)).rejects.toThrow(
        'save failed',
      );
      expect(String(logError.mock.calls[0][0])).toContain(String(NUEVO));
      logError.mockRestore();
    });

    it('logs the old fileId when deleting it fails', async () => {
      const inquilino = estadia(conContrato);
      inquilinoModel.findById.mockResolvedValue(inquilino);
      borrarArchivo.mockRejectedValue(new Error('connection lost'));
      const logError = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await service.subirContrato(ID, PDF);

      expect(String(logError.mock.calls[0][0])).toContain(
        String(conContrato.contrato.fileId),
      );
      logError.mockRestore();
    });

    it('keeps the previous contract when the upload fails', async () => {
      const inquilino = estadia(conContrato);
      inquilinoModel.findById.mockResolvedValue(inquilino);
      guardar.mockRejectedValue(new Error('upload failed'));

      await expect(service.subirContrato(ID, PDF)).rejects.toThrow(
        'upload failed',
      );
      expect(inquilino.contrato).toBe(conContrato.contrato);
      expect(inquilino.save).not.toHaveBeenCalled();
      expect(borrarArchivo).not.toHaveBeenCalled();
    });

    it('answers 404 for an unknown stay and 409 for a closed one, without storing', async () => {
      inquilinoModel.findById
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(estadia({ fechaSalida: new Date() }));

      await expect(service.subirContrato(ID, PDF)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.subirContrato(ID, PDF)).rejects.toThrow(
        ConflictException,
      );
      expect(guardar).not.toHaveBeenCalled();
    });
  });

  describe('contratoDeEstadia and borrarContratoDeEstadia (plan step 6)', () => {
    it('reads the PDF with its file name', async () => {
      inquilinoModel.findById.mockResolvedValue(estadia(conContrato));
      leer.mockResolvedValue(Buffer.from('%PDF-'));

      const result = await service.contratoDeEstadia(ID);

      expect(leer).toHaveBeenCalledWith(
        inquilinoModel.db,
        conContrato.contrato.fileId,
      );
      expect(result).toEqual({
        pdf: Buffer.from('%PDF-'),
        nombre: 'contrato-12345678.pdf',
      });
    });

    it('answers 404 Todavía no hay contrato cargado without a contract', async () => {
      inquilinoModel.findById.mockResolvedValue(estadia());

      await expect(service.contratoDeEstadia(ID)).rejects.toThrow(
        new NotFoundException(SIN_CONTRATO),
      );
      expect(leer).not.toHaveBeenCalled();
    });

    it('answers the same 404 when the file is missing from GridFS', async () => {
      inquilinoModel.findById.mockResolvedValue(estadia(conContrato));
      leer.mockResolvedValue(null);

      await expect(service.contratoDeEstadia(ID)).rejects.toThrow(
        new NotFoundException(SIN_CONTRATO),
      );
    });

    it('deletes: clears the contract, saves, then deletes the file', async () => {
      const inquilino = estadia(conContrato);
      inquilinoModel.findById.mockResolvedValue(inquilino);
      borrarArchivo.mockResolvedValue(undefined);

      await service.borrarContratoDeEstadia(ID);

      expect(inquilino.contrato).toBeNull();
      expect(inquilino.save).toHaveBeenCalled();
      expect(borrarArchivo).toHaveBeenCalledWith(
        inquilinoModel.db,
        conContrato.contrato.fileId,
      );
      // The expiry is a separate field and stays.
      expect(inquilino.fechaVencimientoContrato).toEqual(
        conContrato.fechaVencimientoContrato,
      );
    });

    it('answers 404 when deleting a stay without contract', async () => {
      const inquilino = estadia();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await expect(service.borrarContratoDeEstadia(ID)).rejects.toThrow(
        new NotFoundException(SIN_CONTRATO),
      );
      expect(inquilino.save).not.toHaveBeenCalled();
    });
  });

  describe('contratoDeCuenta (plan step 7)', () => {
    it('reads the PDF of the current stay found by DNI and email', async () => {
      inquilinoModel.findOne.mockReturnValue(
        query(estadia({ ...conContrato, unidad: null })),
      );
      leer.mockResolvedValue(Buffer.from('%PDF-'));

      const result = await service.contratoDeCuenta(
        '12345678',
        'jennifer@example.com',
      );

      expect(inquilinoModel.findOne).toHaveBeenCalledWith({
        dniNormalizado: '12345678',
        email: 'jennifer@example.com',
        fechaSalida: null,
      });
      expect(result).toEqual({
        pdf: Buffer.from('%PDF-'),
        nombre: 'contrato-12345678.pdf',
      });
    });

    it.each([
      ['without a current stay (also a released one)', null],
      ['when the current stay has no contract', 'sin'],
    ])('answers 404 %s', async (_caso, valor) => {
      inquilinoModel.findOne.mockReturnValue(
        query(valor === null ? null : estadia()),
      );

      await expect(
        service.contratoDeCuenta('12345678', 'jennifer@example.com'),
      ).rejects.toThrow(new NotFoundException(SIN_CONTRATO));
      expect(leer).not.toHaveBeenCalled();
    });
  });

  describe('liberar and borrar (plan step 8)', () => {
    it('liberar keeps the contract and its file', async () => {
      const inquilino = estadia(conContrato);
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await service.liberar(ID, { fechaSalida: '2026-12-20' });

      expect(inquilino.contrato).toBe(conContrato.contrato);
      expect(borrarArchivo).not.toHaveBeenCalled();
    });

    it('borrar deletes the PDFs of every stay of the DNI before deleting the documents', async () => {
      const cerrada = { contrato: { fileId: new Types.ObjectId() } };
      const vigente = { contrato: conContrato.contrato };
      inquilinoModel.findById.mockResolvedValue(estadia(conContrato));
      inquilinoModel.find.mockReturnValue(query([vigente, cerrada]));
      const orden: string[] = [];
      borrarArchivo.mockImplementation(() => {
        orden.push('archivo');
        return Promise.resolve();
      });
      userModel.deleteOne.mockImplementation(() => {
        orden.push('cuenta');
        return Promise.resolve({ deletedCount: 1 });
      });
      inquilinoModel.deleteMany.mockResolvedValue({ deletedCount: 1 });
      inquilinoModel.deleteOne.mockResolvedValue({ deletedCount: 1 });

      await service.borrar(ID);

      expect(inquilinoModel.find).toHaveBeenCalledWith(
        { dniNormalizado: '12345678' },
        { contrato: 1 },
      );
      expect(borrarArchivo).toHaveBeenCalledWith(
        inquilinoModel.db,
        vigente.contrato.fileId,
      );
      expect(borrarArchivo).toHaveBeenCalledWith(
        inquilinoModel.db,
        cerrada.contrato.fileId,
      );
      expect(orden).toEqual(['archivo', 'archivo', 'cuenta']);
    });

    it('borrar without a DNI only looks at the current stay', async () => {
      inquilinoModel.findById.mockResolvedValue(
        estadia({ ...conContrato, dniNormalizado: '' }),
      );
      inquilinoModel.find.mockReturnValue(query([]));
      inquilinoModel.deleteOne.mockResolvedValue({ deletedCount: 1 });

      await service.borrar(ID);

      expect(inquilinoModel.find).toHaveBeenCalledWith(
        { _id: ID },
        { contrato: 1 },
      );
    });

    it('borrar does not touch the documents when deleting a file fails', async () => {
      inquilinoModel.findById.mockResolvedValue(estadia(conContrato));
      inquilinoModel.find.mockReturnValue(
        query([{ contrato: conContrato.contrato }]),
      );
      borrarArchivo.mockRejectedValue(new Error('connection lost'));

      await expect(service.borrar(ID)).rejects.toThrow('connection lost');
      expect(userModel.deleteOne).not.toHaveBeenCalled();
      expect(inquilinoModel.deleteOne).not.toHaveBeenCalled();
    });
  });
  describe('sent receipts on liberar and borrar (SPEC 19)', () => {
    const CERRADA = new Types.ObjectId();
    const archivoA = new Types.ObjectId();
    const archivoB = new Types.ObjectId();

    it('liberar keeps the receipts and their files', async () => {
      inquilinoModel.findById.mockResolvedValue(estadia());

      await service.liberar(ID, { fechaSalida: '2026-12-20' });

      expect(comprobanteModel.find).not.toHaveBeenCalled();
      expect(comprobanteModel.deleteMany).not.toHaveBeenCalled();
      expect(borrarRecibo).not.toHaveBeenCalled();
    });

    it('borrar deletes the receipt files and records of every stay of the DNI before the documents', async () => {
      const vigente = estadia();
      inquilinoModel.findById.mockResolvedValue(vigente);
      inquilinoModel.find.mockReturnValue(
        query([
          { _id: vigente._id, contrato: null },
          { _id: CERRADA, contrato: null },
        ]),
      );
      comprobanteModel.find.mockReturnValue(
        query([{ archivoId: archivoA }, { archivoId: archivoB }]),
      );
      const orden: string[] = [];
      borrarRecibo.mockImplementation(() => {
        orden.push('archivo');
        return Promise.resolve();
      });
      comprobanteModel.deleteMany.mockImplementation(() => {
        orden.push('recibos');
        return Promise.resolve({ deletedCount: 2 });
      });
      userModel.deleteOne.mockImplementation(() => {
        orden.push('cuenta');
        return Promise.resolve({ deletedCount: 1 });
      });
      inquilinoModel.deleteMany.mockResolvedValue({ deletedCount: 1 });
      inquilinoModel.deleteOne.mockResolvedValue({ deletedCount: 1 });

      await service.borrar(ID);

      const estadias = { inquilino: { $in: [vigente._id, CERRADA] } };
      expect(comprobanteModel.find).toHaveBeenCalledWith(estadias, {
        archivoId: 1,
      });
      expect(borrarRecibo).toHaveBeenCalledWith(inquilinoModel.db, archivoA);
      expect(borrarRecibo).toHaveBeenCalledWith(inquilinoModel.db, archivoB);
      expect(comprobanteModel.deleteMany).toHaveBeenCalledWith(estadias);
      expect(orden).toEqual(['archivo', 'archivo', 'recibos', 'cuenta']);
    });

    it('borrar includes the current stay even if the stay query misses it', async () => {
      const vigente = estadia({ dniNormalizado: '' });
      inquilinoModel.findById.mockResolvedValue(vigente);
      inquilinoModel.find.mockReturnValue(query([]));
      inquilinoModel.deleteOne.mockResolvedValue({ deletedCount: 1 });

      await service.borrar(ID);

      expect(comprobanteModel.deleteMany).toHaveBeenCalledWith({
        inquilino: { $in: [vigente._id] },
      });
    });

    it('borrar does not touch the documents when deleting a receipt file fails', async () => {
      const vigente = estadia();
      inquilinoModel.findById.mockResolvedValue(vigente);
      inquilinoModel.find.mockReturnValue(
        query([{ _id: vigente._id, contrato: null }]),
      );
      comprobanteModel.find.mockReturnValue(query([{ archivoId: archivoA }]));
      borrarRecibo.mockRejectedValue(new Error('connection lost'));

      await expect(service.borrar(ID)).rejects.toThrow('connection lost');
      expect(comprobanteModel.deleteMany).not.toHaveBeenCalled();
      expect(userModel.deleteOne).not.toHaveBeenCalled();
      expect(inquilinoModel.deleteOne).not.toHaveBeenCalled();
    });
  });
});
