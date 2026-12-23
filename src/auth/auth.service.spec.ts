import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { User } from './schemas/user.schema';

describe('AuthService (admin login)', () => {
  let service: AuthService;
  const userModel = { findOne: jest.fn(), findByIdAndUpdate: jest.fn() };
  const jwt = { sign: jest.fn().mockReturnValue('signed') };
  let hash: string;

  beforeAll(async () => {
    hash = await bcrypt.hash('secret123', 4);
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  const user = (role: string) => {
    const fields = { _id: 'u1', email: 'a@x.com', password: hash, role };
    return { ...fields, toObject: () => ({ ...fields }) };
  };

  it('signs a token with the admin role', async () => {
    userModel.findOne.mockResolvedValue(user('admin'));
    const res = await service.login({
      email: 'a@x.com',
      password: 'secret123',
    });
    expect(res.access_token).toBe('signed');
    expect(jwt.sign).toHaveBeenCalledWith({
      email: 'a@x.com',
      sub: 'u1',
      role: 'admin',
    });
  });

  it('rejects a tenant account with 401 Credenciales incorrectas', async () => {
    userModel.findOne.mockResolvedValue(user('inquilino'));
    await expect(
      service.login({ email: 'a@x.com', password: 'secret123' }),
    ).rejects.toThrow(new UnauthorizedException('Credenciales incorrectas'));
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(userModel.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects an account without password (Google only)', async () => {
    userModel.findOne.mockResolvedValue({
      ...user('admin'),
      password: undefined,
    });
    await expect(
      service.login({ email: 'a@x.com', password: 'secret123' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
