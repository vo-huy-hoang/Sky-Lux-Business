import '../database/setup-numeric-parser';
import { registerAs } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { resolveDatabaseCredentials } from '../database/database-credentials.util';

export default registerAs('database', (): TypeOrmModuleOptions => {
  const { username, password } = resolveDatabaseCredentials(process.env);

  return {
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username,
    password,
    database: process.env.DB_NAME || 'skylux',
    entities: [__dirname + '/../modules/**/*.entity{.ts,.js}'],
    migrations: [__dirname + '/../database/migrations/*{.ts,.js}'],
    // Production migrations are applied once by the deployment pipeline.
    migrationsRun: false,
    subscribers: [__dirname + '/../database/subscribers/*{.ts,.js}'],
    synchronize: false,
    logging: process.env.NODE_ENV !== 'production',
  };
});
