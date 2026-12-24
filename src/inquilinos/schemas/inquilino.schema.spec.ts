import mongoose, { Types } from 'mongoose';
import { Inquilino, InquilinoSchema } from './inquilino.schema';

describe('InquilinoSchema', () => {
  const Model = mongoose.model<Inquilino>(
    'InquilinoSchemaSpec',
    InquilinoSchema,
  );

  const datos = {
    nombre: 'Jennifer',
    apellido: 'Martínez',
    dni: '12.345.678',
    dniNormalizado: '12345678',
    email: 'jennifer@example.com',
    sede: new Types.ObjectId(),
    fechaEntrada: new Date('2026-12-01'),
  };

  it('leaves the contract expiry and the contract null when they are not given (SPEC 17)', () => {
    const estadia = new Model(datos);

    expect(estadia.fechaVencimientoContrato).toBeNull();
    expect(estadia.contrato).toBeNull();
    expect(estadia.validateSync()).toBeUndefined();
  });

  it('keeps the contract file reference, size and upload date', () => {
    const fileId = new Types.ObjectId();
    const subidoEn = new Date('2026-12-23T10:00:00.000Z');
    const estadia = new Model({
      ...datos,
      fechaVencimientoContrato: new Date('2027-12-01'),
      contrato: { fileId, tamano: 2048, subidoEn },
    });

    expect(estadia.validateSync()).toBeUndefined();
    expect(estadia.fechaVencimientoContrato).toEqual(new Date('2027-12-01'));
    expect(estadia.contrato?.fileId).toEqual(fileId);
    expect(estadia.contrato?.tamano).toBe(2048);
    expect(estadia.contrato?.subidoEn).toEqual(subidoEn);
  });

  it('never serializes the contract file id (PATCH and liberar return the document)', () => {
    const estadia = new Model({
      ...datos,
      contrato: {
        fileId: new Types.ObjectId(),
        tamano: 2048,
        subidoEn: new Date(),
      },
    });

    const json = JSON.parse(JSON.stringify(estadia)) as {
      contrato: Record<string, unknown>;
      nombre: string;
    };

    expect(json.nombre).toBe('Jennifer');
    expect(Object.keys(json.contrato).sort()).toEqual(['subidoEn', 'tamano']);
    expect(json.contrato.tamano).toBe(2048);
  });
});
