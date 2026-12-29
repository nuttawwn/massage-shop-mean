import 'dotenv/config';

const required = (name: string, fallback?: string) => {
  const v = process.env[name] ?? fallback;
  if (!v) throw new Error(`Missing env ${name} (ดู .env.example)`);
  return v;
};

export const config = {
  port: Number(process.env.PORT ?? 3000),
  mongoUrl: required('MONGO_URL', 'mongodb://localhost:27017/massage_shop'),
  jwtSecret: required('JWT_SECRET', process.env.NODE_ENV === 'production' ? undefined : 'dev-only-secret'),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:4200',
};
