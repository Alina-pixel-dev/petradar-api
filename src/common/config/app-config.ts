export interface AppConfig {
  port: number; storage: 'memory' | 'postgres'; databaseUrl: string;
  jwtSecret: string; jwtTtlSec: number; paymentSecret: string; paymentBaseUrl: string;
  uploadDir: string; publicBaseUrl: string;
  scoring: { w1: number; w2: number; w3: number; alphaPerHour: number; threshold: number };
}

/** Единственное место чтения переменных окружения (принцип SRP, DRY). */
export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const num = (v: string | undefined, d: number): number => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);
  return {
    port: num(env.PORT, 3000),
    storage: env.STORAGE === 'postgres' ? 'postgres' : 'memory',
    databaseUrl: env.DATABASE_URL ?? 'postgres://petradar:petradar@localhost:5432/petradar',
    jwtSecret: env.JWT_SECRET ?? 'dev-secret-change-me',
    jwtTtlSec: num(env.JWT_TTL_SEC, 3600),
    paymentSecret: env.PAYMENT_SECRET ?? 'dev-payment-secret',
    paymentBaseUrl: env.PAYMENT_BASE_URL ?? 'https://checkout.example-gateway.test/pay',
    uploadDir: env.UPLOAD_DIR ?? './uploads',
    publicBaseUrl: env.PUBLIC_BASE_URL ?? 'http://localhost:3000',
    scoring: { w1: num(env.W1, 0.4), w2: num(env.W2, 0.2), w3: num(env.W3, 0.4), alphaPerHour: num(env.ALPHA_PER_HOUR, 0.02), threshold: num(env.K_THRESHOLD, 0.65) },
  };
}
