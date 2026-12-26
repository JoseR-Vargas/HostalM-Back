import { Logger } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Inquilino } from '../inquilinos/schemas/inquilino.schema';
import {
  ComprobantesEnviadosService,
  GUARDADO_TIMEOUT_MS,
} from './comprobantes-enviados.service';
import { borrarComprobante, guardarComprobante } from './comprobantes.storage';
import { ComprobanteEnviado } from './schemas/comprobante-enviado.schema';

jest.mock('./comprobantes.storage', () => ({
  guardarComprobante: jest.fn(),
  borrarComprobante: jest.fn(),
}));

const guardarArchivo = jest.mocked(guardarComprobante);
const borrarArchivo = jest.mocked(borrarComprobante);

const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) });

const ESTADIA = new Types.ObjectId();
const ARCHIVO = new Types.ObjectId();
const PDF = Buffer.from('%PDF-1.4 recibo');
const AHORA = new Date('2026-12-24T18:00:00.000Z');

const envio = (fields: object = {}) => ({
  inquilinoId: ESTADIA.toString(),
  tipo: 'pago' as const,
  periodo: 'Diciembre 2026',
  pdf: PDF,
  nombreArchivo: 'Comprobante_Pago_Ana_Diciembre_2026.pdf',
  messageId: '<abc@gmail.com>',
  ...fields,
});

describe('ComprobantesEnviadosService.guardar (SPEC 19)', () => {
  let service: ComprobantesEnviadosService;
  let logError: jest.SpyInstance;
  const db = { name: 'test-db' };
  const inquilinoModel = { findById: jest.fn(), db };
  const comprobanteModel = { create: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const moduleRef = await Test.createTestingModule({
      providers: [
        ComprobantesEnviadosService,
        { provide: getModelToken(Inquilino.name), useValue: inquilinoModel },
        {
          provide: getModelToken(ComprobanteEnviado.name),
          useValue: comprobanteModel,
        },
      ],
    }).compile();
    service = moduleRef.get(ComprobantesEnviadosService);
    guardarArchivo.mockResolvedValue(ARCHIVO as never);
  });

  it('stores the PDF and its record for a current stay and answers true', async () => {
    inquilinoModel.findById.mockReturnValue(
      lean({ _id: ESTADIA, fechaSalida: null }),
    );
    comprobanteModel.create.mockResolvedValue({});

    await expect(service.guardar(envio(), AHORA)).resolves.toBe(true);

    expect(inquilinoModel.findById).toHaveBeenCalledWith(ESTADIA.toString());
    expect(guardarArchivo).toHaveBeenCalledWith(db, PDF, {
      nombreArchivo: 'Comprobante_Pago_Ana_Diciembre_2026.pdf',
      inquilino: ESTADIA,
      tipo: 'pago',
    });
    expect(comprobanteModel.create).toHaveBeenCalledWith({
      inquilino: ESTADIA,
      tipo: 'pago',
      periodo: 'Diciembre 2026',
      archivoId: ARCHIVO,
      nombreArchivo: 'Comprobante_Pago_Ana_Diciembre_2026.pdf',
      messageId: '<abc@gmail.com>',
      enviadoEn: AHORA,
    });
  });

  it.each([
    [undefined],
    [''],
    ['   '],
    ['no-es-un-id'],
    [['x']],
    ['abcdefghijkl'],
  ])(
    'answers false without reading anything when inquilinoId is missing or invalid (%p)',
    async (inquilinoId) => {
      await expect(
        service.guardar(envio({ inquilinoId }), AHORA),
      ).resolves.toBe(false);
      expect(inquilinoModel.findById).not.toHaveBeenCalled();
      expect(guardarArchivo).not.toHaveBeenCalled();
    },
  );

  it('answers false for a stay that does not exist or already ended', async () => {
    inquilinoModel.findById
      .mockReturnValueOnce(lean(null))
      .mockReturnValueOnce(lean({ _id: ESTADIA, fechaSalida: new Date() }));

    await expect(service.guardar(envio(), AHORA)).resolves.toBe(false);
    await expect(service.guardar(envio(), AHORA)).resolves.toBe(false);
    expect(guardarArchivo).not.toHaveBeenCalled();
    expect(comprobanteModel.create).not.toHaveBeenCalled();
  });

  it('answers false and logs when GridFS fails, without saving a record', async () => {
    inquilinoModel.findById.mockReturnValue(
      lean({ _id: ESTADIA, fechaSalida: null }),
    );
    guardarArchivo.mockRejectedValue(new Error('disk full'));

    await expect(service.guardar(envio(), AHORA)).resolves.toBe(false);
    expect(comprobanteModel.create).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalled();
  });

  it('removes the stored file when the record cannot be saved', async () => {
    inquilinoModel.findById.mockReturnValue(
      lean({ _id: ESTADIA, fechaSalida: null }),
    );
    comprobanteModel.create.mockRejectedValue(new Error('write conflict'));
    borrarArchivo.mockResolvedValue(undefined);

    await expect(service.guardar(envio(), AHORA)).resolves.toBe(false);
    expect(borrarArchivo).toHaveBeenCalledWith(db, ARCHIVO);
  });

  it('answers false when reading the stay fails', async () => {
    inquilinoModel.findById.mockReturnValue({
      lean: () => Promise.reject(new Error('connection lost')),
    });

    await expect(service.guardar(envio(), AHORA)).resolves.toBe(false);
  });
  describe('guardarConLimite (SPEC 20)', () => {
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    it('answers what guardar answers when it finishes in time, and leaves no timer behind', async () => {
      jest.useFakeTimers();
      const guardar = jest.spyOn(service, 'guardar').mockResolvedValue(true);

      await expect(service.guardarConLimite(envio())).resolves.toBe(true);
      expect(guardar).toHaveBeenCalledWith(envio());
      expect(jest.getTimerCount()).toBe(0);
    });

    it('answers false after 5 seconds when guardar is still running, and logs a warning', async () => {
      jest.useFakeTimers();
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      jest
        .spyOn(service, 'guardar')
        .mockReturnValue(new Promise<boolean>(() => undefined));

      const resultado = service.guardarConLimite(envio());
      await jest.advanceTimersByTimeAsync(4999);
      let terminado = false;
      void resultado.then(() => (terminado = true));
      await Promise.resolve();
      expect(terminado).toBe(false);

      await jest.advanceTimersByTimeAsync(1);
      await expect(resultado).resolves.toBe(false);
      expect(GUARDADO_TIMEOUT_MS).toBe(5000);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('<abc@gmail.com>'),
      );
    });
    it('lets a late save finish and logs its final result, leaving no timer behind', async () => {
      jest.useFakeTimers();
      const log = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      let terminar: (ok: boolean) => void = () => undefined;
      jest
        .spyOn(service, 'guardar')
        .mockReturnValue(
          new Promise<boolean>((resolve) => (terminar = resolve)),
        );

      const resultado = service.guardarConLimite(envio());
      await jest.advanceTimersByTimeAsync(5000);
      await expect(resultado).resolves.toBe(false);
      expect(jest.getTimerCount()).toBe(0);

      terminar(true);
      await jest.advanceTimersByTimeAsync(0);
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('<abc@gmail.com>'),
      );
      expect(log.mock.calls[0][0]).toContain('guardado: true');
    });
    it('logs a late save that ends with false', async () => {
      jest.useFakeTimers();
      const log = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      let terminar: (ok: boolean) => void = () => undefined;
      jest
        .spyOn(service, 'guardar')
        .mockReturnValue(
          new Promise<boolean>((resolve) => (terminar = resolve)),
        );

      const resultado = service.guardarConLimite(envio());
      await jest.advanceTimersByTimeAsync(5000);
      await expect(resultado).resolves.toBe(false);
      terminar(false);
      await jest.advanceTimersByTimeAsync(0);
      expect(log.mock.calls[0][0]).toContain('guardado: false');
    });

    it.each([
      ['in time', 0],
      ['after the limit', 6000],
    ])(
      'answers false and logs when guardar rejects %s, with no unhandled rejection',
      async (_caso, demora) => {
        jest.useFakeTimers();
        jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
        const unhandled = jest.fn();
        process.on('unhandledRejection', unhandled);
        jest
          .spyOn(service, 'guardar')
          .mockReturnValue(
            new Promise<boolean>((_resolve, reject) =>
              setTimeout(() => reject(new Error('boom')), demora),
            ),
          );

        const resultado = service.guardarConLimite(envio());
        await jest.advanceTimersByTimeAsync(7000);
        await expect(resultado).resolves.toBe(false);
        await jest.advanceTimersByTimeAsync(0);
        jest.useRealTimers();
        await new Promise((r) => setImmediate(r));
        process.off('unhandledRejection', unhandled);

        expect(unhandled).not.toHaveBeenCalled();
        expect(logError).toHaveBeenCalled();
      },
    );
  });
});
