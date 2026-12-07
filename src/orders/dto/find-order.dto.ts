import { IsOptional, IsString, IsUUID } from 'class-validator';

// Para consultar / cancelar / re-pagar una orden.
// Si viene userId, se valida que la orden le pertenezca (los ADMIN no lo mandan).
export class FindOrderDto {
  @IsUUID()
  id!: string;

  @IsOptional()
  @IsString()
  userId?: string;
}
