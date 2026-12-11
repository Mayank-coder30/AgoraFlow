import {
  ArgumentsHost,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AppExceptionFilter } from './app-exception.filter';
import { AppError, ErrorCodes } from '../../shared/errors';

function createMockHost() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('AppExceptionFilter', () => {
  const filter = new AppExceptionFilter();

  it('formats AppError without leaking internal metadata', () => {
    const { host, status, json } = createMockHost();
    const err = new AppError(ErrorCodes.ORG_NOT_FOUND, 'Org missing', 404, {
      secretInternal: 'do-not-expose',
    });

    filter.catch(err, host);

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      success: false,
      error: {
        code: ErrorCodes.ORG_NOT_FOUND,
        message: 'Org missing',
      },
    });
  });

  it('preserves ValidationPipe error arrays on HttpException', () => {
    const { host, status, json } = createMockHost();
    const err = new BadRequestException([
      'email must be an email',
      'password is too short',
    ]);

    filter.catch(err, host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      success: false,
      error: {
        code: ErrorCodes.VALIDATION_ERROR,
        message: 'email must be an email; password is too short',
        details: ['email must be an email', 'password is too short'],
      },
    });
  });

  it('preserves Terminus ServiceUnavailableException health payload', () => {
    const { host, status, json } = createMockHost();
    const payload = {
      status: 'error',
      info: { database: { status: 'up' } },
      error: { redis: { status: 'down' } },
      details: { database: { status: 'up' }, redis: { status: 'down' } },
    };

    filter.catch(new ServiceUnavailableException(payload), host);

    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith(payload);
  });

  it('returns safe 500 error for unexpected exceptions', () => {
    const { host, status, json } = createMockHost();

    filter.catch(new Error('sensitive SQL details'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
      },
    });
  });
});
