import { Type } from 'class-transformer';
import { IsInt, IsPositive } from 'class-validator';

export class OrderItemDto {
  // Id del evento (events-ms). @Type convierte a número antes de validar.
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  eventId!: number;

  // Número de boletos: entero mayor a 0.
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  quantity!: number;

  // `price` NO viene del cliente: el servidor lo obtiene de events-ms.
}
