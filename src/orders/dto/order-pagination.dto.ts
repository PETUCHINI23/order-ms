import { IsEnum, IsOptional, IsString } from 'class-validator';
import { OrderStatusList } from '../enum/order.enum';
import { PaginationDto } from 'src/common/dto';
import { OrderStatus } from 'src/generated/prisma/enums';

export class OrderPaginationDto extends PaginationDto {
  @IsOptional()
  @IsEnum(OrderStatusList, {
    message: `Valid status are ${OrderStatusList.join(', ')}`,
  })
  status?: OrderStatus;

  // Si viene, solo se regresan las órdenes de ese usuario ("mis órdenes")
  @IsOptional()
  @IsString()
  userId?: string;
}
