const dotenv = require('dotenv');

dotenv.config();

const REQUIRED_VARS = [
    'DB_HOST',
    'DB_USER',
    'DB_PASSWORD',
    'DB_NAME',
    'SESSION_SECRET',
    'MAIL_USER',
    'MAIL_PASS',
    'VNP_TMN_CODE',
    'VNP_HASH_SECRET',
    'APP_URL',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
];

const missing = REQUIRED_VARS.filter((name) => {
    const value = process.env[name];
    if (name === 'DB_PASSWORD') {
        return value === undefined;
    }
    return !value || value.trim() === '';
});

if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

const env = Object.freeze({
    PORT: process.env.PORT || '3000',
    APP_URL: process.env.APP_URL.trim().replace(/\/+$/, ''),

    // Database (MySQL)
    DB_HOST: process.env.DB_HOST.trim(),
    DB_USER: process.env.DB_USER.trim(),
    DB_PASSWORD: process.env.DB_PASSWORD,
    DB_NAME: process.env.DB_NAME.trim(),

    // Session & Auth
    SESSION_SECRET: process.env.SESSION_SECRET,
    ACCESS_TOKEN_SCKEY: process.env.ACCESS_TOKEN_SCKEY || '',
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID.trim(),
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET.trim(),

    // Mail (Nodemailer Gmail)
    MAIL_USER: process.env.MAIL_USER.trim(),
    MAIL_PASS: process.env.MAIL_PASS,

    // Payments (VNPay & PayPal)
    VNP_TMN_CODE: process.env.VNP_TMN_CODE.trim(),
    VNP_HASH_SECRET: process.env.VNP_HASH_SECRET.trim(),
    PAYPAL_MODE: process.env.PAYPAL_MODE || 'sandbox',
    PAYPAL_CLIENT_ID: process.env.PAYPAL_CLIENT_ID || '',
    PAYPAL_CLIENT_SECRET: process.env.PAYPAL_CLIENT_SECRET || '',
    VND_TO_USD_EXCHANGE_RATE: process.env.VND_TO_USD_EXCHANGE_RATE || '',
    USD_TO_VND_EXCHANGE_RATE: process.env.USD_TO_VND_EXCHANGE_RATE || '',

    // Google Drive API v3
    GOOGLE_CLIENT_ID_DRIVE: process.env.GOOGLE_CLIENT_ID_DRIVE || '',
    GOOGLE_CLIENT_SECRET_DRIVE: process.env.GOOGLE_CLIENT_SECRET_DRIVE || '',
    GOOGLE_REDIRECT_URI_DRIVE: process.env.GOOGLE_REDIRECT_URI_DRIVE || '',
    GOOGLE_REFRESH_TOKEN: process.env.GOOGLE_REFRESH_TOKEN || '',
    PROJECT_FOLDER_ID_DRIVE: process.env.PROJECT_FOLDER_ID_DRIVE || '',
    AVATAR_FOLDER_ID_DRIVE: process.env.AVATAR_FOLDER_ID_DRIVE || '',
});

module.exports = env;
