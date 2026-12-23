import { AppModule } from './app.module';
import { AuthService } from './auth/auth.service';
import { InquilinosService } from './inquilinos/inquilinos.service';
import { SedesService } from './sedes/sedes.service';

describe('AppModule.onModuleInit', () => {
  it('creates the admin user, migrates stored units and stays, then ensures the principal sede', async () => {
    const calls: string[] = [];
    const authService = {
      createInitialUser: jest.fn(() => {
        calls.push('admin');
        return Promise.resolve();
      }),
    } as unknown as AuthService;
    const sedesService = {
      asegurarSedePrincipal: jest.fn(() => {
        calls.push('sede');
        return Promise.resolve();
      }),
      migrarSedeDeUnidades: jest.fn(() => {
        calls.push('migracion');
        return Promise.resolve(0);
      }),
    } as unknown as SedesService;

    const inquilinosService = {
      migrarSedeEIndiceDeInquilinos: jest.fn(() => {
        calls.push('inquilinos');
        return Promise.resolve({
          sedesCompletadas: 0,
          indiceReemplazado: false,
        });
      }),
    } as unknown as InquilinosService;

    await new AppModule(
      authService,
      sedesService,
      inquilinosService,
    ).onModuleInit();

    // Stays copy their sede from units, so units are migrated first.
    expect(calls).toEqual(['admin', 'migracion', 'inquilinos', 'sede']);
  });
});
