// Las pruebas nunca leen .env ni usan una URI de la base de la aplicación.
process.env.NODE_ENV = 'test';
process.env.LOG_FILE_ENABLED = 'false';
process.env.LOG_LEVEL = 'error';
