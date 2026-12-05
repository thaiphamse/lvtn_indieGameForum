const nodemailer = require('nodemailer');
const env = require('../../configs/env');

// Cấu hình nodemailer
const transporter = nodemailer.createTransport({
    service: 'Gmail',
    auth: {
        user: env.MAIL_USER,
        pass: env.MAIL_PASS
    }
});

module.exports = transporter