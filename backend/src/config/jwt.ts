import 'dotenv/config';

export const JWT_SECRET = process.env.JWT_SECRET || 'hosteldesk_jwt_secret_key_2026';
export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '12h';
