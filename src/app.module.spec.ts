import { AppModule } from './app.module';
import { AuthService } from './auth/auth.service';
import { SedesService } from './sedes/sedes.service';

describe('AppModule.onModuleInit', () => {
  it('creates the admin user, migrates stored units, then ensures the principal sede', async () => {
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

    await new AppModule(authService, sedesService).onModuleInit();

    expect(calls).toEqual(['admin', 'migracion', 'sede']);
  });
});
