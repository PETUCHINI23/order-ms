import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { envs } from './config/envs';
import {
  HttpStatus,
  Logger,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import {
  MicroserviceOptions,
  RpcException,
  Transport,
} from '@nestjs/microservices';

// Junta los mensajes de validación, incluyendo los de objetos anidados
const flattenErrors = (errors: ValidationError[]): string[] =>
  errors.flatMap((error) => [
    ...Object.values(error.constraints ?? {}),
    ...flattenErrors(error.children ?? []),
  ]);

async function bootstrap() {
  const logger = new Logger('Orders Microservice Main');
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AppModule,
    {
      transport: Transport.NATS,
      options: { servers: envs.natsServers },
    },
  );
  app.enableShutdownHooks();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      // Errores de validación como RpcException para que el gateway responda 400
      exceptionFactory: (errors) =>
        new RpcException({
          status: HttpStatus.BAD_REQUEST,
          message: flattenErrors(errors),
        }),
    }),
  );
  await app.listen();
  logger.log(`Orders microservice running on port ${envs.port}`);
}
void bootstrap();
