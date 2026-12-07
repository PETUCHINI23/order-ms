import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { envs } from 'src/config/envs';
import { NATS_SERVICE } from 'src/config/services';

const natsClient = ClientsModule.register([
  {
    name: NATS_SERVICE,
    transport: Transport.NATS,
    options: {
      // OJO: la opción correcta es `servers` (antes decía `server` y se ignoraba)
      servers: envs.natsServers,
    },
  },
]);

@Module({
  imports: [natsClient],
  exports: [natsClient],
})
export class NatsModule {}
