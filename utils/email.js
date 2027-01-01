const nodemailer = require('nodemailer');
const pug = require('pug');

module.exports = class Email {
  constructor(user, url) {
    this.to = user.email;
    this.from = `Hassan Ibrahim <${process.env.EMAIL_FROM}>`;
    this.firstname = user.name.split(' ')[0];
    this.url = url;
  }

  newTransport() {
    return nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: process.env.EMAIL_PORT,
      auth: {
        user: process.env.EMAIL_USERNAME,
        pass: process.env.EMAIL_PASSWORD
      }
    });
  }

  async send(template, subject, text) {
    // 1) Render HTML based on a pug template
    const html = pug.renderFile(`${__dirname}/../views/email/${template}.pug`, {
      firstname: this.firstname,
      url: this.url,
      subject
    });

    // 2) Define email options
    const mailOptions = {
      from: this.from,
      to: this.to,
      subject,
      html,
      text
    };

    // 3) Create a transport and send email

    await this.newTransport().sendMail(mailOptions);
  }

  async sendWelcomeEmail() {
    await this.send(
      'welcome',
      'Welcome to Natours!',
      `Hi ${this.firstname},\n\nWelcome to Natours!\nOpen your account to add a profile photo or update your details:\n${this.url}\n\nThe Natours team`
    );
  }

  async sendPasswordReset() {
    await this.send(
      'passwordReset',
      'Reset your Natours password',
      `Hi ${this.firstname},\n\nChoose a new password using this single-use link within 10 minutes:\n${this.url}\n\nIf you did not request this, ignore this email.`
    );
  }
};
