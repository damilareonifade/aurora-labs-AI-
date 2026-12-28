import 'dotenv/config';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { databaseOptions } from './src/database';

export const AppDataSource = new DataSource(databaseOptions());
