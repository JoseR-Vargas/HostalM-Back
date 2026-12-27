import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { InquilinosService } from '../inquilinos/inquilinos.service';
import { CalculosMedidorService } from './calculos-medidor.service';
import { CalculoMedidor } from './schemas/calculo-medidor.schema';

describe('CalculosMedidorService.getEstadisticasByHabitacion (SPEC 22)', () => {
  let service: CalculosMedidorService;
  const sort = jest.fn();
  const model = { find: jest.fn(() => ({ sort })) };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CalculosMedidorService,
        { provide: getModelToken(CalculoMedidor.name), useValue: model },
        { provide: getConnectionToken(), useValue: {} },
        { provide: InquilinosService, useValue: {} },
      ],
    }).compile();
    service = moduleRef.get(CalculosMedidorService);
  });

  it('returns only consumption figures, even when old readings still store an amount', async () => {
    const nueva = { consumoCalculado: 30 };
    const vieja = {
      consumoCalculado: 10,
      montoTotal: 4392.6,
      precioKWH: 439.26,
    };
    sort.mockResolvedValue([nueva, vieja]);

    await expect(service.getEstadisticasByHabitacion('4')).resolves.toEqual({
      habitacion: '4',
      totalRegistros: 2,
      totalConsumo: 40,
      promedioConsumo: 20,
      ultimaLectura: nueva,
    });
    expect(model.find).toHaveBeenCalledWith({ habitacion: '4' });
    expect(sort).toHaveBeenCalledWith({ fechaRegistro: -1 });
  });

  it('returns null when the room has no readings', async () => {
    sort.mockResolvedValue([]);

    await expect(service.getEstadisticasByHabitacion('4')).resolves.toBeNull();
  });
});
