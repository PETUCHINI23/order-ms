import { IsEmail, IsIn, IsOptional, IsString } from 'class-validator';

// Usuario autenticado; lo inyecta el gateway desde el token JWT
export class OrderUserDto {
  @IsString()
  id!: string;

  @IsString()
  name!: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsIn(['USER', 'ADMIN'])
  role?: 'USER' | 'ADMIN';
}
