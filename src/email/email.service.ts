import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

@Injectable()
export class EmailService {
    private readonly resend: Resend;
    private readonly fromAddress: string;
    private readonly fromName: string;
    private readonly logger = new Logger(EmailService.name);

    constructor(private config: ConfigService) {
        this.resend = new Resend(this.config.getOrThrow<string>('RESEND_API_KEY'));
        this.fromAddress =
            this.config.get<string>('RESEND_FROM_EMAIL') ?? 'onboarding@resend.dev';
        this.fromName = this.config.get<string>('RESEND_FROM_NAME') ?? 'ArtAnimator';
    }

    async sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
        const { data, error } = await this.resend.emails.send({
            from: `${this.fromName} <${this.fromAddress}>`,
            to: [to],
            subject: 'Reset your password',
            html: `
        <p>We received a request to reset your password.</p>
        <p><a href="${resetUrl}">Click here to reset your password</a></p>
        <p>This link expires in 3 minutes. If you didn't request this, you can safely ignore this email.</p>
      `,
        });

        if (error) {
            this.logger.error(`Failed to send password reset email to ${to}: ${error.message}`);
            throw new Error('Failed to send password reset email');
        }

        this.logger.log(`Password reset email sent to ${to} (id: ${data?.id})`);
    }
}